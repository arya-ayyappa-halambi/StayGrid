"""
Analytics router (Role-Gated: PLATFORM_ADMIN, CHAIN_ADMIN, BRANCH_MANAGER):
- 5 Rubric SQL Insight Cards (with inspectable SQL strings for DBMS viva)
- Branch-scoped Sustainability Impact Metrics (Water, Energy, Food Waste)
- Scikit-Learn 90-Day Occupancy & Revenue Forecast + Apply Pricing
"""

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from app.auth import AuthUser, require_roles
from app.database import db_readonly, db_transaction
from app.ml_engine import generate_90_day_forecast

router = APIRouter(prefix="/api/analytics", tags=["analytics"])

ANALYTICS_ROLES = ("PLATFORM_ADMIN", "CHAIN_ADMIN", "BRANCH_MANAGER")


def _enforce_analytics_scope(user: AuthUser, branch_id: Optional[int]) -> Optional[int]:
    if user.role == "BRANCH_MANAGER":
        if branch_id is not None and user.branch_id is not None and branch_id != user.branch_id:
            raise HTTPException(status_code=403, detail="Branch Managers can only view analytics for their own branch")
        return user.branch_id
    if user.role == "CHAIN_ADMIN" and branch_id is not None and user.chain_id is not None:
        with db_readonly() as cur:
            cur.execute("SELECT chain_id FROM hotel_branches WHERE branch_id = %s", (branch_id,))
            row = cur.fetchone()
            if not row or row["chain_id"] != user.chain_id:
                raise HTTPException(status_code=403, detail="Chain Admins can only view analytics for their own chain")
    return branch_id


SQL_REVENUE_BY_BRANCH = """
SELECT hb.branch_id, hb.name AS branch_name, hb.city,
       COUNT(b.booking_id) AS total_bookings,
       ROUND(COALESCE(SUM(i.grand_total_inr), 0), 2) AS total_revenue_inr,
       ROUND(COALESCE(AVG(i.grand_total_inr), 0), 2) AS avg_booking_value_inr
FROM hotel_branches hb
LEFT JOIN bookings b ON hb.branch_id = b.branch_id AND b.status != 'CANCELLED'
LEFT JOIN invoices i ON b.booking_id = i.booking_id
{branch_filter}
GROUP BY hb.branch_id, hb.name, hb.city
ORDER BY total_revenue_inr DESC;
""".strip()

SQL_HIGH_VALUE_GUESTS = """
SELECT g.guest_id, g.full_name, g.loyalty_tier,
       COUNT(b.booking_id) AS stay_count,
       ROUND(SUM(i.grand_total_inr), 2) AS lifetime_spend_inr
FROM guests g
JOIN bookings b ON g.guest_id = b.guest_id
JOIN invoices i ON b.booking_id = i.booking_id
WHERE b.status != 'CANCELLED' {and_branch}
GROUP BY g.guest_id, g.full_name, g.loyalty_tier
HAVING lifetime_spend_inr > (
    SELECT COALESCE(AVG(sub.guest_total), 0)
    FROM (
        SELECT SUM(i2.grand_total_inr) AS guest_total
        FROM bookings b2
        JOIN invoices i2 ON b2.booking_id = i2.booking_id
        WHERE b2.status != 'CANCELLED' {and_branch_sub}
        GROUP BY b2.guest_id
    ) sub
)
ORDER BY lifetime_spend_inr DESC
LIMIT 10;
""".strip()

SQL_ROOM_UTILIZATION = """
SELECT rt.type_name,
       COUNT(DISTINCT r.room_id) AS inventory_count,
       COUNT(b.booking_id) AS total_bookings,
       COALESCE(ROUND(SUM(DATEDIFF(b.check_out_date, b.check_in_date)), 0), 0) AS total_room_nights,
       ROUND(AVG(rt.base_price_inr), 2) AS avg_nightly_rate_inr
FROM room_types rt
JOIN rooms r ON rt.room_type_id = r.room_type_id
LEFT JOIN bookings b ON r.room_id = b.room_id AND b.status != 'CANCELLED'
{branch_filter}
GROUP BY rt.type_name
ORDER BY total_room_nights DESC;
""".strip()

SQL_DINING_PEAK_SLOTS = """
SELECT tr.time_slot,
       COUNT(tr.reservation_id) AS reservation_count,
       SUM(tr.party_size) AS total_covers,
       ROUND(AVG(tr.party_size), 1) AS avg_party_size
FROM table_reservations tr
JOIN restaurants rest ON tr.restaurant_id = rest.restaurant_id
WHERE tr.status != 'CANCELLED' {and_branch}
GROUP BY tr.time_slot
ORDER BY total_covers DESC;
""".strip()

SQL_PAYROLL_VS_REVENUE = """
SELECT branch_name, city, paid_staff_count,
       total_payroll_inr, total_revenue_inr,
       ROUND((total_payroll_inr * 100.0) / NULLIF(total_revenue_inr, 0), 2) AS payroll_to_revenue_pct
FROM vw_branch_payroll_vs_revenue
{branch_filter}
ORDER BY total_revenue_inr DESC;
""".strip()


@router.get("/rubric-insights")
def get_rubric_insights(
    branch_id: Optional[int] = Query(default=None),
    user: AuthUser = Depends(require_roles(*ANALYTICS_ROLES)),
):
    scoped_branch = _enforce_analytics_scope(user, branch_id)
    chain_scope = user.chain_id if (user.role == "CHAIN_ADMIN" and scoped_branch is None) else None
    with db_readonly() as cur:
        if scoped_branch is not None:
            q1 = SQL_REVENUE_BY_BRANCH.format(branch_filter="WHERE hb.branch_id = %s")
            q2 = SQL_HIGH_VALUE_GUESTS.format(and_branch="AND b.branch_id = %s", and_branch_sub="AND b2.branch_id = %s")
            q3 = SQL_ROOM_UTILIZATION.format(branch_filter="WHERE rt.branch_id = %s")
            q4 = SQL_DINING_PEAK_SLOTS.format(and_branch="AND rest.branch_id = %s")
            q5 = SQL_PAYROLL_VS_REVENUE.format(branch_filter="WHERE branch_id = %s")
            cur.execute(q1, (scoped_branch,))
            revenue_by_branch = cur.fetchall()
            cur.execute(q2, (scoped_branch, scoped_branch))
            high_value_guests = cur.fetchall()
            cur.execute(q3, (scoped_branch,))
            room_utilization = cur.fetchall()
            cur.execute(q4, (scoped_branch,))
            dining_peak_slots = cur.fetchall()
            cur.execute(q5, (scoped_branch,))
            payroll_vs_revenue = cur.fetchall()
        elif chain_scope is not None:
            q1 = SQL_REVENUE_BY_BRANCH.format(branch_filter="WHERE hb.chain_id = %s")
            q2 = SQL_HIGH_VALUE_GUESTS.format(
                and_branch="AND b.branch_id IN (SELECT branch_id FROM hotel_branches WHERE chain_id = %s)",
                and_branch_sub="AND b2.branch_id IN (SELECT branch_id FROM hotel_branches WHERE chain_id = %s)",
            )
            q3 = SQL_ROOM_UTILIZATION.format(branch_filter="WHERE rt.branch_id IN (SELECT branch_id FROM hotel_branches WHERE chain_id = %s)")
            q4 = SQL_DINING_PEAK_SLOTS.format(and_branch="AND rest.branch_id IN (SELECT branch_id FROM hotel_branches WHERE chain_id = %s)")
            q5 = SQL_PAYROLL_VS_REVENUE.format(branch_filter="WHERE branch_id IN (SELECT branch_id FROM hotel_branches WHERE chain_id = %s)")
            cur.execute(q1, (chain_scope,))
            revenue_by_branch = cur.fetchall()
            cur.execute(q2, (chain_scope, chain_scope))
            high_value_guests = cur.fetchall()
            cur.execute(q3, (chain_scope,))
            room_utilization = cur.fetchall()
            cur.execute(q4, (chain_scope,))
            dining_peak_slots = cur.fetchall()
            cur.execute(q5, (chain_scope,))
            payroll_vs_revenue = cur.fetchall()
        else:
            q1 = SQL_REVENUE_BY_BRANCH.format(branch_filter="")
            q2 = SQL_HIGH_VALUE_GUESTS.format(and_branch="", and_branch_sub="")
            q3 = SQL_ROOM_UTILIZATION.format(branch_filter="")
            q4 = SQL_DINING_PEAK_SLOTS.format(and_branch="")
            q5 = SQL_PAYROLL_VS_REVENUE.format(branch_filter="")
            cur.execute(q1)
            revenue_by_branch = cur.fetchall()
            cur.execute(q2)
            high_value_guests = cur.fetchall()
            cur.execute(q3)
            room_utilization = cur.fetchall()
            cur.execute(q4)
            dining_peak_slots = cur.fetchall()
            cur.execute(q5)
            payroll_vs_revenue = cur.fetchall()

    return {
        "insights": [
            {
                "id": "revenue_by_branch",
                "title": "Branch Revenue & Booking Volume",
                "description": "Multi-table LEFT JOIN with GROUP BY computing live branch revenue from invoices.",
                "sql": q1,
                "rows": revenue_by_branch,
            },
            {
                "id": "high_value_guests",
                "title": "High-Value Guests (Above-Average LTV)",
                "description": "Nested Subquery comparing each guest's lifetime spend against global average.",
                "sql": q2,
                "rows": high_value_guests,
            },
            {
                "id": "room_utilization",
                "title": "Room Category Utilization & Nights",
                "description": "LEFT JOIN aggregation computing room nights sold and inventory efficiency.",
                "sql": q3,
                "rows": room_utilization,
            },
            {
                "id": "dining_peak_slots",
                "title": "Restaurant Peak Dining Slots",
                "description": "Time-slot demand aggregation across branch restaurants.",
                "sql": q4,
                "rows": dining_peak_slots,
            },
            {
                "id": "payroll_vs_revenue",
                "title": "Societal & Fair-Wage Analytics (Payroll vs Revenue)",
                "description": "SQL View vw_branch_payroll_vs_revenue measuring staff wage equity.",
                "sql": q5,
                "rows": payroll_vs_revenue,
            },
        ]
    }


@router.get("/sustainability")
def get_sustainability_metrics(
    branch_id: Optional[int] = Query(default=None),
    user: AuthUser = Depends(require_roles(*ANALYTICS_ROLES)),
):
    scoped_branch = _enforce_analytics_scope(user, branch_id)
    chain_scope = user.chain_id if (user.role == "CHAIN_ADMIN" and scoped_branch is None) else None
    with db_readonly() as cur:
        if scoped_branch is not None:
            where_sql = "WHERE hb.branch_id = %s"
            params: tuple = (scoped_branch,)
        elif chain_scope is not None:
            where_sql = "WHERE hb.chain_id = %s"
            params = (chain_scope,)
        else:
            where_sql = ""
            params = ()
        cur.execute(
            f"""
            SELECT hb.branch_id, hb.name AS branch_name, hb.city, hb.eco_certified,
                   COUNT(b.booking_id) AS total_bookings,
                   SUM(CASE WHEN b.eco_stay_opted THEN 1 ELSE 0 END) AS eco_bookings,
                   COALESCE(SUM(CASE WHEN b.eco_stay_opted THEN DATEDIFF(b.check_out_date, b.check_in_date) ELSE 0 END), 0) AS eco_nights,
                   COALESCE(SUM(CASE WHEN b.eco_stay_opted THEN DATEDIFF(b.check_out_date, b.check_in_date) * 140 ELSE 0 END), 0) AS water_saved_liters,
                   COALESCE(SUM(CASE WHEN b.eco_stay_opted THEN DATEDIFF(b.check_out_date, b.check_in_date) * 8.5 ELSE 0 END), 0) AS energy_saved_kwh,
                   COALESCE(SUM(CASE WHEN b.eco_stay_opted THEN DATEDIFF(b.check_out_date, b.check_in_date) * 1.2 ELSE 0 END), 0) AS food_waste_reduced_kg
            FROM hotel_branches hb
            LEFT JOIN bookings b ON hb.branch_id = b.branch_id AND b.status != 'CANCELLED'
            {where_sql}
            GROUP BY hb.branch_id, hb.name, hb.city, hb.eco_certified
            ORDER BY water_saved_liters DESC
            """,
            params,
        )
        branches = cur.fetchall()
        for b in branches:
            b["eco_certified"] = bool(b["eco_certified"])
            b["eco_bookings"] = int(b["eco_bookings"] or 0)
            b["eco_nights"] = int(b["eco_nights"] or 0)
            b["total_bookings"] = int(b["total_bookings"] or 0)
            b["water_saved_liters"] = float(b["water_saved_liters"])
            b["energy_saved_kwh"] = float(b["energy_saved_kwh"])
            b["food_waste_reduced_kg"] = float(b["food_waste_reduced_kg"])

        eco_where = f"AND {where_sql.replace('WHERE ', '')}" if where_sql else ""
        cur.execute(
            f"""
            SELECT b.booking_id,
                   CONCAT('SG-', YEAR(b.check_in_date), '-', LPAD(b.booking_id, 6, '0')) AS booking_code,
                   g.full_name AS guest_name,
                   hb.name AS branch_name,
                   hb.city,
                   DATE_FORMAT(b.check_in_date, '%%Y-%%m-%%d') AS check_in_date,
                   DATE_FORMAT(b.check_out_date, '%%Y-%%m-%%d') AS check_out_date,
                   DATEDIFF(b.check_out_date, b.check_in_date) AS nights,
                   DATEDIFF(b.check_out_date, b.check_in_date) * 140 AS water_saved_liters,
                   ROUND(DATEDIFF(b.check_out_date, b.check_in_date) * 8.5, 1) AS energy_saved_kwh,
                   ROUND(DATEDIFF(b.check_out_date, b.check_in_date) * 1.2, 1) AS food_waste_reduced_kg,
                   b.status
            FROM bookings b
            JOIN guests g ON b.guest_id = g.guest_id
            JOIN hotel_branches hb ON b.branch_id = hb.branch_id
            WHERE b.status != 'CANCELLED'
              AND b.eco_stay_opted = 1
              {eco_where}
            ORDER BY b.booking_id DESC
            LIMIT 25
            """,
            params,
        )
        recent_eco_bookings = cur.fetchall()
        for r in recent_eco_bookings:
            r["nights"] = int(r["nights"] or 0)
            r["water_saved_liters"] = float(r["water_saved_liters"] or 0)
            r["energy_saved_kwh"] = float(r["energy_saved_kwh"] or 0)
            r["food_waste_reduced_kg"] = float(r["food_waste_reduced_kg"] or 0)

    total_eco_bookings = sum(b["eco_bookings"] for b in branches)
    total_all_bookings = sum(b["total_bookings"] for b in branches)
    total_eco_nights = sum(b["eco_nights"] for b in branches)
    totals = {
        "water_saved_liters": round(sum(b["water_saved_liters"] for b in branches), 1),
        "energy_saved_kwh": round(sum(b["energy_saved_kwh"] for b in branches), 1),
        "food_waste_reduced_kg": round(sum(b["food_waste_reduced_kg"] for b in branches), 1),
        "eco_bookings": total_eco_bookings,
        "total_bookings": total_all_bookings,
        "eco_nights": total_eco_nights,
        "eco_adoption_pct": round(
            (total_eco_bookings * 100.0) / max(1, total_all_bookings),
            1,
        ) if total_all_bookings > 0 else 0.0,
    }
    return {
        "totals": totals,
        "methodology": {
            "water_per_eco_night_l": 140,
            "energy_per_eco_night_kwh": 8.5,
            "food_waste_per_eco_night_kg": 1.2,
        },
        "branches": branches,
        "recent_eco_bookings": recent_eco_bookings,
    }


@router.get("/forecast")
def get_ml_forecast(
    branch_id: Optional[int] = Query(default=None),
    user: AuthUser = Depends(require_roles(*ANALYTICS_ROLES)),
):
    scoped_branch = _enforce_analytics_scope(user, branch_id)
    return generate_90_day_forecast(branch_id=scoped_branch)


class ApplyPricingRequest(BaseModel):
    branch_id: int
    multiplier: float = Field(gt=0.5, le=2.0)


@router.patch("/apply-pricing")
def apply_ml_pricing(
    req: ApplyPricingRequest,
    user: AuthUser = Depends(require_roles(*ANALYTICS_ROLES)),
):
    _enforce_analytics_scope(user, req.branch_id)
    with db_transaction() as cur:
        cur.execute(
            "UPDATE room_types SET base_price_inr = ROUND(base_price_inr * %s, -1) WHERE branch_id = %s",
            (req.multiplier, req.branch_id),
        )
        updated_count = cur.rowcount
        if updated_count == 0:
            raise HTTPException(status_code=404, detail="No room types found for this branch")
        cur.execute(
            "SELECT room_type_id, type_name, CAST(base_price_inr AS DOUBLE) AS base_price_inr FROM room_types WHERE branch_id = %s",
            (req.branch_id,),
        )
        updated_rooms = cur.fetchall()
    return {"branch_id": req.branch_id, "multiplier": req.multiplier, "updated_count": updated_count, "room_types": updated_rooms}


@router.get("/historical")
def get_historical_analysis(
    branch_id: Optional[int] = Query(default=None),
    user: AuthUser = Depends(require_roles(*ANALYTICS_ROLES)),
):
    scoped_branch = _enforce_analytics_scope(user, branch_id)
    with db_readonly() as cur:
        where_branch = "WHERE b.branch_id = %s" if scoped_branch is not None else ""
        params = ("%Y-%m", scoped_branch, "%Y-%m") if scoped_branch is not None else ("%Y-%m", "%Y-%m")
        cur.execute(
            f"""
            SELECT DATE_FORMAT(b.check_in_date, %s) AS month_label,
                   COUNT(b.booking_id) AS total_bookings,
                   SUM(CASE WHEN b.status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled_bookings,
                   ROUND(SUM(CASE WHEN b.status != 'CANCELLED' THEN b.total_amount_inr ELSE 0 END), 2) AS revenue_inr
            FROM bookings b
            {where_branch}
            GROUP BY DATE_FORMAT(b.check_in_date, %s)
            ORDER BY month_label DESC
            LIMIT 12
            """,
            params,
        )
        monthly = cur.fetchall()
        for m in monthly:
            m["revenue_inr"] = float(m["revenue_inr"] or 0)
            m["cancelled_bookings"] = int(m["cancelled_bookings"] or 0)
            m["total_bookings"] = int(m["total_bookings"] or 0)
    return {"monthly": list(reversed(monthly))}
