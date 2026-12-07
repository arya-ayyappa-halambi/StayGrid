"""
Scikit-Learn RandomForestRegressor reading directly from MySQL View `vw_ml_daily_occupancy`.
Provides 90-day occupancy & revenue forecast + dynamic pricing recommendations.
"""

from datetime import date, timedelta
from typing import Optional
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from app.database import db_readonly


def generate_90_day_forecast(branch_id: Optional[int] = None) -> dict:
    with db_readonly() as cur:
        query = """
            SELECT branch_id, star_rating, eco_certified, stay_date,
                   day_of_week, month_num, occupancy_pct,
                   avg_booking_value_inr, daily_revenue_inr, total_rooms
            FROM vw_ml_daily_occupancy
        """
        params = []
        if branch_id is not None:
            query += " WHERE branch_id = %s"
            params.append(branch_id)
        cur.execute(query, tuple(params))
        rows = cur.fetchall()

    if not rows or len(rows) < 14:
        return {
            "status": "insufficient_data",
            "branch_id": branch_id or 1,
            "recorded_bookings": len(rows) if rows else 0,
            "required_minimum": 14,
            "forecast": [],
            "model_r2": 0.0,
            "summary": {"avg_predicted_occupancy": 0.0, "projected_90d_revenue_inr": 0.0},
        }

    df = pd.DataFrame(rows)
    for col in ["branch_id", "star_rating", "eco_certified", "day_of_week", "month_num", "occupancy_pct", "avg_booking_value_inr", "daily_revenue_inr", "total_rooms"]:
        df[col] = pd.to_numeric(df[col], errors="coerce").fillna(0.0)

    features = ["branch_id", "star_rating", "eco_certified", "day_of_week", "month_num"]
    X = df[features].values
    y_occ = df["occupancy_pct"].values
    y_rev = df["daily_revenue_inr"].values

    occ_model = RandomForestRegressor(n_estimators=60, max_depth=8, random_state=42)
    rev_model = RandomForestRegressor(n_estimators=60, max_depth=8, random_state=42)
    occ_model.fit(X, y_occ)
    rev_model.fit(X, y_rev)
    r2_score = round(float(occ_model.score(X, y_occ)), 3)

    # Use representative branch metadata
    ref = df.groupby("branch_id").first().reset_index()
    if branch_id is not None:
        target_branches = ref[ref["branch_id"] == branch_id]
    else:
        target_branches = ref.head(1)

    if target_branches.empty:
        target_branches = ref.head(1)

    b_row = target_branches.iloc[0]
    b_id_val = int(b_row["branch_id"])
    stars_val = float(b_row["star_rating"])
    eco_val = float(b_row["eco_certified"])

    today = date.today()
    forecast_points = []
    for offset in range(1, 91):
        f_date = today + timedelta(days=offset)
        # MySQL DAYOFWEEK: 1=Sunday..7=Saturday
        mysql_dow = ((f_date.weekday() + 1) % 7) + 1
        x_pred = np.array([[b_id_val, stars_val, eco_val, mysql_dow, f_date.month]])
        pred_occ = float(np.clip(occ_model.predict(x_pred)[0], 15.0, 98.0))
        pred_rev = float(max(0.0, rev_model.predict(x_pred)[0]))

        if pred_occ >= 78.0:
            pricing_action = "SURGE_15_PCT"
        elif pred_occ <= 42.0:
            pricing_action = "DISCOUNT_10_PCT"
        else:
            pricing_action = "OPTIMAL_BASE"

        forecast_points.append({
            "date": f_date.isoformat(),
            "predicted_occupancy_pct": round(pred_occ, 1),
            "predicted_revenue_inr": round(pred_rev, 2),
            "pricing_action": pricing_action,
        })

    avg_occ = round(sum(p["predicted_occupancy_pct"] for p in forecast_points) / len(forecast_points), 1)
    total_rev = round(sum(p["predicted_revenue_inr"] for p in forecast_points), 2)

    if avg_occ >= 72.0:
        recommended_multiplier = 1.12
        strategy_headline = f"High demand projected ({avg_occ}% avg occupancy) — recommend +12% surge on branch room rates."
    elif avg_occ <= 45.0:
        recommended_multiplier = 0.92
        strategy_headline = f"Soft demand projected ({avg_occ}% avg occupancy) — recommend -8% promotional rate to boost bookings."
    else:
        recommended_multiplier = 1.05
        strategy_headline = f"Steady demand projected ({avg_occ}% avg occupancy) — recommend +5% yield optimization."

    return {
        "branch_id": b_id_val,
        "model_r2": r2_score,
        "forecast": forecast_points,
        "summary": {
            "avg_predicted_occupancy": avg_occ,
            "projected_90d_revenue_inr": total_rev,
            "recommended_multiplier": recommended_multiplier,
            "strategy_headline": strategy_headline,
        },
    }
