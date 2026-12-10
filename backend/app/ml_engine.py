"""
Scikit-Learn RandomForestRegressor reading directly from MySQL View `vw_ml_daily_occupancy`.
Provides 90-day daily forecast, 12-month seasonal forecast, day-of-week & season breakdowns,
locality/city benchmarking, and data-driven dynamic pricing recommendations.
"""

from calendar import monthrange
from datetime import date, timedelta
from typing import Optional
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from app.database import db_readonly

SEASON_DEFS = [
    ("Peak Winter", "Nov – Feb", [11, 12, 1, 2]),
    ("Summer Holiday", "Mar – Jun", [3, 4, 5, 6]),
    ("Monsoon Value", "Jul – Sep", [7, 8, 9]),
    ("Festive Shoulder", "Oct", [10]),
]

DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _season_for_month(month_num: int) -> str:
    for name, _, months in SEASON_DEFS:
        if month_num in months:
            return name
    return "Peak Winter"


def _add_months(year: int, month: int, offset: int) -> tuple[int, int]:
    total = (year * 12 + (month - 1)) + offset
    return total // 12, (total % 12) + 1


def generate_90_day_forecast(branch_id: Optional[int] = None) -> dict:
    with db_readonly() as cur:
        base_query = """
            SELECT branch_id, star_rating, eco_certified, stay_date,
                   day_of_week, month_num, occupancy_pct,
                   avg_booking_value_inr, daily_revenue_inr, total_rooms
            FROM vw_ml_daily_occupancy
        """
        cur.execute(base_query)
        all_rows = cur.fetchall()
        if branch_id is not None:
            rows = [r for r in all_rows if int(r["branch_id"]) == int(branch_id)]
        else:
            rows = all_rows

    if not rows or len(rows) < 14:
        return {
            "status": "insufficient_data",
            "branch_id": branch_id or 1,
            "recorded_bookings": len(rows) if rows else 0,
            "required_minimum": 14,
            "forecast": [],
            "monthly_forecast": [],
            "day_of_week_breakdown": [],
            "season_breakdown": [],
            "locality_comparison": [],
            "recommendations": [],
            "model_r2": 0.0,
            "summary": {"avg_predicted_occupancy": 0.0, "projected_90d_revenue_inr": 0.0},
        }

    df = pd.DataFrame(rows)
    for col in [
        "branch_id",
        "star_rating",
        "eco_certified",
        "day_of_week",
        "month_num",
        "occupancy_pct",
        "avg_booking_value_inr",
        "daily_revenue_inr",
        "total_rooms",
    ]:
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

    # Portfolio-wide peer model (so Locality & Peers predicts each peer branch from its own real history)
    all_df = pd.DataFrame(all_rows)
    for col in [
        "branch_id",
        "star_rating",
        "eco_certified",
        "day_of_week",
        "month_num",
        "occupancy_pct",
        "avg_booking_value_inr",
        "daily_revenue_inr",
        "total_rooms",
    ]:
        all_df[col] = pd.to_numeric(all_df[col], errors="coerce").fillna(0.0)
    peer_day_counts = all_df.groupby("branch_id").size().to_dict()
    if branch_id is None:
        peer_occ_model = occ_model
        peer_rev_model = rev_model
    else:
        peer_occ_model = RandomForestRegressor(n_estimators=60, max_depth=8, random_state=42)
        peer_rev_model = RandomForestRegressor(n_estimators=60, max_depth=8, random_state=42)
        peer_occ_model.fit(all_df[features].values, all_df["occupancy_pct"].values)
        peer_rev_model.fit(all_df[features].values, all_df["daily_revenue_inr"].values)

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

    # Fetch branch metadata, base nightly rate, eco adoption, and peer locality metrics
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT hb.branch_id, hb.chain_id, hb.name AS branch_name, hb.city, hb.address,
                   hb.star_rating, hb.eco_certified,
                   COALESCE(ROUND(AVG(rt.base_price_inr), 0), 5000) AS avg_nightly_rate_inr
            FROM hotel_branches hb
            LEFT JOIN room_types rt ON hb.branch_id = rt.branch_id
            WHERE hb.branch_id = %s
            GROUP BY hb.branch_id, hb.chain_id, hb.name, hb.city, hb.address, hb.star_rating, hb.eco_certified
            """,
            (b_id_val,),
        )
        branch_meta = cur.fetchone() or {
            "branch_id": b_id_val,
            "chain_id": 1,
            "branch_name": f"Branch #{b_id_val}",
            "city": "Bengaluru",
            "address": "",
            "avg_nightly_rate_inr": 5000,
        }
        base_rate_inr = float(branch_meta["avg_nightly_rate_inr"] or 5000)
        chain_id_val = int(branch_meta["chain_id"] or 1)

        cur.execute(
            """
            SELECT COUNT(*) AS total_bookings,
                   SUM(CASE WHEN eco_stay_opted THEN 1 ELSE 0 END) AS eco_bookings
            FROM bookings
            WHERE branch_id = %s AND status != 'CANCELLED'
            """,
            (b_id_val,),
        )
        eco_row = cur.fetchone() or {"total_bookings": 0, "eco_bookings": 0}
        total_bk = int(eco_row["total_bookings"] or 0)
        eco_bk = int(eco_row["eco_bookings"] or 0)
        eco_adoption_pct = round((eco_bk * 100.0) / total_bk, 1) if total_bk > 0 else 0.0

        # Locality / peer comparison across chain (or platform if branch_id is None)
        if branch_id is not None:
            cur.execute(
                """
                SELECT hb.branch_id, hb.name AS branch_name, hb.city, hb.address,
                       hb.star_rating, hb.eco_certified,
                       COALESCE(ROUND(AVG(rt.base_price_inr), 0), 0) AS avg_nightly_rate_inr,
                       COALESCE(ROUND(AVG(v.occupancy_pct), 1), 0) AS historical_occupancy_pct,
                       COALESCE(ROUND(SUM(v.daily_revenue_inr), 0), 0) AS historical_revenue_inr
                FROM hotel_branches hb
                LEFT JOIN room_types rt ON hb.branch_id = rt.branch_id
                LEFT JOIN vw_ml_daily_occupancy v ON hb.branch_id = v.branch_id
                WHERE hb.chain_id = %s AND hb.is_active = TRUE AND hb.property_type IN ('STAY_ONLY', 'STAY_AND_DINING')
                GROUP BY hb.branch_id, hb.name, hb.city, hb.address, hb.star_rating, hb.eco_certified
                ORDER BY historical_revenue_inr DESC
                LIMIT 10
                """,
                (chain_id_val,),
            )
        else:
            cur.execute(
                """
                SELECT hb.branch_id, hb.name AS branch_name, hb.city, hb.address,
                       hb.star_rating, hb.eco_certified,
                       COALESCE(ROUND(AVG(rt.base_price_inr), 0), 0) AS avg_nightly_rate_inr,
                       COALESCE(ROUND(AVG(v.occupancy_pct), 1), 0) AS historical_occupancy_pct,
                       COALESCE(ROUND(SUM(v.daily_revenue_inr), 0), 0) AS historical_revenue_inr
                FROM hotel_branches hb
                LEFT JOIN room_types rt ON hb.branch_id = rt.branch_id
                LEFT JOIN vw_ml_daily_occupancy v ON hb.branch_id = v.branch_id
                WHERE hb.is_active = TRUE AND hb.property_type IN ('STAY_ONLY', 'STAY_AND_DINING')
                GROUP BY hb.branch_id, hb.name, hb.city, hb.address, hb.star_rating, hb.eco_certified
                ORDER BY historical_revenue_inr DESC
                LIMIT 10
                """
            )
        peer_rows = cur.fetchall()

    # 1. 90-day daily forecast
    today = date.today()
    forecast_points = []
    for offset in range(1, 91):
        f_date = today + timedelta(days=offset)
        mysql_dow = ((f_date.weekday() + 1) % 7) + 1
        x_pred = np.array([[b_id_val, stars_val, eco_val, mysql_dow, f_date.month]])
        pred_occ = float(np.clip(occ_model.predict(x_pred)[0], 0.0, 100.0))
        pred_rev = float(max(0.0, rev_model.predict(x_pred)[0]))

        if pred_occ >= 78.0:
            pricing_action = "SURGE_15_PCT"
            day_mult = 1.15
        elif pred_occ <= 42.0:
            pricing_action = "DISCOUNT_10_PCT"
            day_mult = 0.90
        else:
            pricing_action = "OPTIMAL_BASE"
            day_mult = 1.00

        forecast_points.append({
            "date": f_date.isoformat(),
            "day_name": DAY_NAMES[f_date.weekday()],
            "is_weekend": f_date.weekday() >= 4,
            "season": _season_for_month(f_date.month),
            "predicted_occupancy_pct": round(pred_occ, 1),
            "predicted_revenue_inr": round(pred_rev, 2),
            "recommended_rate_inr": round(base_rate_inr * day_mult, 0),
            "pricing_action": pricing_action,
        })

    # 2. Day-of-week breakdown (Mon..Sun)
    dow_breakdown = []
    for idx, d_name in enumerate(DAY_NAMES):
        pts = [p for p in forecast_points if p["day_name"] == d_name]
        avg_d_occ = round(sum(p["predicted_occupancy_pct"] for p in pts) / max(1, len(pts)), 1)
        avg_d_rev = round(sum(p["predicted_revenue_inr"] for p in pts) / max(1, len(pts)), 0)
        if avg_d_occ >= 65.0:
            tier = "PEAK"
            adj = 12
        elif avg_d_occ <= 35.0:
            tier = "SOFT"
            adj = -8
        else:
            tier = "STEADY"
            adj = 4
        dow_breakdown.append({
            "day_name": d_name,
            "is_weekend": idx >= 4,
            "avg_occupancy_pct": avg_d_occ,
            "avg_daily_revenue_inr": avg_d_rev,
            "demand_tier": tier,
            "suggested_adjustment_pct": adj,
        })

    # 3. 12-Month forward forecast
    monthly_forecast = []
    for m_off in range(0, 12):
        yr, mo = _add_months(today.year, today.month, m_off)
        days_in_mo = monthrange(yr, mo)[1]
        # Predict across all 7 days of week for that month
        m_occs = []
        m_revs = []
        for dow in range(1, 8):
            x_m = np.array([[b_id_val, stars_val, eco_val, dow, mo]])
            m_occs.append(float(np.clip(occ_model.predict(x_m)[0], 0.0, 100.0)))
            m_revs.append(float(max(0.0, rev_model.predict(x_m)[0])))
        avg_m_occ = round(sum(m_occs) / 7.0, 1)
        proj_m_rev = round((sum(m_revs) / 7.0) * days_in_mo, 0)
        if avg_m_occ >= 70.0:
            m_action = "SURGE_12_PCT"
            m_mult = 1.12
        elif avg_m_occ <= 40.0:
            m_action = "PROMO_8_PCT"
            m_mult = 0.92
        else:
            m_action = "YIELD_5_PCT"
            m_mult = 1.05
        monthly_forecast.append({
            "month_label": date(yr, mo, 1).strftime("%b %Y"),
            "month_num": mo,
            "year": yr,
            "season": _season_for_month(mo),
            "predicted_occupancy_pct": avg_m_occ,
            "projected_revenue_inr": proj_m_rev,
            "recommended_multiplier": m_mult,
            "pricing_action": m_action,
        })

    # 4. Season-based breakdown
    season_breakdown = []
    for s_name, m_label, months in SEASON_DEFS:
        s_occs = []
        s_revs = []
        for mo in months:
            for dow in range(1, 8):
                x_s = np.array([[b_id_val, stars_val, eco_val, dow, mo]])
                s_occs.append(float(np.clip(occ_model.predict(x_s)[0], 0.0, 100.0)))
                s_revs.append(float(max(0.0, rev_model.predict(x_s)[0])))
        avg_s_occ = round(sum(s_occs) / len(s_occs), 1)
        avg_s_rev = round(sum(s_revs) / len(s_revs), 0)
        if avg_s_occ >= 70.0:
            s_mult = 1.15
            s_strategy = "Peak seasonal demand — enforce 2-night min stay & +15% surge pricing."
        elif avg_s_occ <= 40.0:
            s_mult = 0.90
            s_strategy = "Off-peak window — run -10% staycation & dining combo offers."
        else:
            s_mult = 1.05
            s_strategy = "Balanced seasonal flow — apply +5% dynamic yield on weekends."
        season_breakdown.append({
            "season_name": s_name,
            "months_label": m_label,
            "avg_occupancy_pct": avg_s_occ,
            "avg_daily_revenue_inr": avg_s_rev,
            "recommended_multiplier": s_mult,
            "strategy": s_strategy,
        })

    # 5. Locality / city comparison (using portfolio ML 30d prediction when peer branch has >= 14 days of real history)
    locality_comparison = []
    for p in peer_rows:
        p_id = int(p["branch_id"])
        p_stars = float(p["star_rating"] or 4.0)
        p_eco = float(1 if p["eco_certified"] else 0)
        hist_occ = float(p["historical_occupancy_pct"] or 0.0)
        p_days = int(peer_day_counts.get(float(p_id), peer_day_counts.get(p_id, 0)))
        if p_days >= 14:
            p_30_occs = []
            p_30_revs = []
            for offset in range(1, 31):
                f_d = today + timedelta(days=offset)
                m_dow = ((f_d.weekday() + 1) % 7) + 1
                x_p = np.array([[p_id, p_stars, p_eco, m_dow, f_d.month]])
                p_30_occs.append(float(np.clip(peer_occ_model.predict(x_p)[0], 0.0, 100.0)))
                p_30_revs.append(float(max(0.0, peer_rev_model.predict(x_p)[0])))
            pred_30_occ = round(sum(p_30_occs) / 30.0, 1)
            proj_30_rev = round(sum(p_30_revs), 0)
            signal = "SURGE" if pred_30_occ >= 65.0 else ("PROMO" if pred_30_occ <= 35.0 else "STEADY")
        else:
            pred_30_occ = hist_occ
            proj_30_rev = 0.0
            signal = "COLLECTING"
        addr_parts = [part.strip() for part in str(p["address"] or "").split(",") if part.strip()]
        locality_lbl = addr_parts[-2] if len(addr_parts) >= 2 else str(p["city"])
        locality_comparison.append({
            "branch_id": p_id,
            "branch_name": p["branch_name"],
            "city": p["city"],
            "locality": locality_lbl,
            "star_rating": p_stars,
            "eco_certified": bool(p["eco_certified"]),
            "avg_nightly_rate_inr": float(p["avg_nightly_rate_inr"] or 0),
            "historical_occupancy_pct": hist_occ,
            "predicted_30d_occupancy_pct": pred_30_occ,
            "projected_30d_revenue_inr": proj_30_rev,
            "demand_signal": signal,
            "is_current": p_id == b_id_val,
        })

    # 6. Structured, data-driven recommendations
    avg_occ = round(sum(p["predicted_occupancy_pct"] for p in forecast_points) / len(forecast_points), 1)
    total_rev = round(sum(p["predicted_revenue_inr"] for p in forecast_points), 2)

    weekend_days = [d for d in dow_breakdown if d["is_weekend"]]
    weekday_days = [d for d in dow_breakdown if not d["is_weekend"]]
    wknd_occ = round(sum(d["avg_occupancy_pct"] for d in weekend_days) / max(1, len(weekend_days)), 1)
    wkdy_occ = round(sum(d["avg_occupancy_pct"] for d in weekday_days) / max(1, len(weekday_days)), 1)
    peak_day = max(dow_breakdown, key=lambda d: d["avg_occupancy_pct"])
    soft_day = min(dow_breakdown, key=lambda d: d["avg_occupancy_pct"])

    best_season = max(season_breakdown, key=lambda s: s["avg_occupancy_pct"])
    current_season_name = _season_for_month(today.month)
    current_season = next((s for s in season_breakdown if s["season_name"] == current_season_name), season_breakdown[0])

    peer_avg_occ = round(
        sum(l["predicted_30d_occupancy_pct"] for l in locality_comparison) / max(1, len(locality_comparison)),
        1,
    )

    recommendations = [
        {
            "id": "weekend_split",
            "category": "DAY-OF-WEEK YIELD",
            "title": f"Raise {peak_day['day_name']}–Sun rates; stimulate {soft_day['day_name']} midweek",
            "impact_label": f"{wknd_occ}% weekend vs {wkdy_occ}% weekday",
            "reason": f"{peak_day['day_name']} peaks at {peak_day['avg_occupancy_pct']}% while {soft_day['day_name']} dips to {soft_day['avg_occupancy_pct']}%. Apply dynamic weekend uplift and midweek corporate bundles.",
            "suggested_multiplier": 1.10 if wknd_occ >= wkdy_occ + 5 else 1.04,
        },
        {
            "id": "seasonal_strategy",
            "category": "SEASONAL FORECAST",
            "title": f"{current_season['season_name']} ({current_season['months_label']}) Pricing Playbook",
            "impact_label": f"{current_season['avg_occupancy_pct']}% current season • {best_season['season_name']} peaks at {best_season['avg_occupancy_pct']}%",
            "reason": current_season["strategy"],
            "suggested_multiplier": current_season["recommended_multiplier"],
        },
        {
            "id": "locality_benchmark",
            "category": "LOCALITY BENCHMARK",
            "title": f"{branch_meta['city']} vs Peer Portfolio ({len(locality_comparison)} properties)",
            "impact_label": f"{avg_occ}% projected vs {peer_avg_occ}% peer avg",
            "reason": (
                f"{branch_meta['branch_name']} (avg ₹{int(base_rate_inr):,}/night) is outperforming peers by {round(avg_occ - peer_avg_occ, 1)} pts — room to push ADR up."
                if avg_occ >= peer_avg_occ
                else f"{branch_meta['branch_name']} trails peer avg ({peer_avg_occ}%) — targeted promo rates can capture local demand."
            ),
            "suggested_multiplier": 1.06 if avg_occ >= peer_avg_occ else 0.94,
        },
        {
            "id": "eco_bundle",
            "category": "ECO & ANCILLARY",
            "title": "Eco-Stay + Dining Package on Soft Nights",
            "impact_label": f"{eco_adoption_pct}% Eco-Stay adoption ({eco_bk}/{total_bk} bookings)",
            "reason": "Bundling Eco-Stay green credits with F&B dining perks on soft weekdays lifts net RevPAR while cutting water/energy cost per occupied room.",
            "suggested_multiplier": 0.96 if eco_adoption_pct < 45 else 1.02,
        },
    ]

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
        "branch_name": branch_meta["branch_name"],
        "city": branch_meta["city"],
        "base_rate_inr": base_rate_inr,
        "model_r2": r2_score,
        "forecast": forecast_points,
        "monthly_forecast": monthly_forecast,
        "day_of_week_breakdown": dow_breakdown,
        "season_breakdown": season_breakdown,
        "locality_comparison": locality_comparison,
        "recommendations": recommendations,
        "summary": {
            "avg_predicted_occupancy": avg_occ,
            "historical_avg_occupancy": round(float(df["occupancy_pct"].mean()), 1),
            "training_days_count": int(len(df)),
            "projected_90d_revenue_inr": total_rev,
            "recommended_multiplier": recommended_multiplier,
            "strategy_headline": strategy_headline,
        },
    }
