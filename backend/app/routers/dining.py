"""
Dining router:
- Restaurant discovery (DINING_ONLY + STAY_AND_DINING)
- Live table availability by date, time slot & zone
- Specific table or auto-assigned table reservations with SG-DIN-YYYY-XXXXXX reference
- Closed-loop ERP Restaurant Host Desk (CONFIRMED -> SEATED -> COMPLETED / CANCELLED + Walk-In)
"""

from datetime import date, datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from app.auth import AuthUser, get_current_user, require_authenticated_guest, require_roles
from app.database import db_readonly, db_transaction
from app.rate_limit import rate_limit

router = APIRouter(prefix="/api/dining", tags=["dining"])


class CreateTableReservationRequest(BaseModel):
    restaurant_id: int
    reservation_date: date
    time_slot: str
    party_size: int = Field(ge=1, le=20)
    table_id: Optional[int] = None
    special_requests: Optional[str] = None
    guest_id: int = 1
    guest_name: Optional[str] = None
    guest_email: Optional[str] = None
    guest_phone: Optional[str] = None


class ReservationStatusUpdate(BaseModel):
    status: str


@router.get("/restaurants")
def list_restaurants(
    q: Optional[str] = Query(default=None),
    city: Optional[str] = Query(default=None),
):
    with db_readonly() as cur:
        query = """
            SELECT r.restaurant_id, r.branch_id, r.name, r.cuisine_type,
                   CAST(r.avg_cost_for_two_inr AS DOUBLE) AS avg_cost_for_two_inr,
                   TIME_FORMAT(r.opening_time, %s) AS opening_time,
                   TIME_FORMAT(r.closing_time, %s) AS closing_time,
                   r.total_tables, r.total_capacity,
                   CAST(r.rating AS DOUBLE) AS rating, r.image_url,
                   hb.name AS branch_name, hb.city, hb.property_type,
                   CAST(hb.latitude AS DOUBLE) AS latitude,
                   CAST(hb.longitude AS DOUBLE) AS longitude
            FROM restaurants r
            JOIN hotel_branches hb ON r.branch_id = hb.branch_id
            WHERE hb.is_active = TRUE
              AND hb.property_type IN ('DINING_ONLY', 'STAY_AND_DINING')
        """
        params: list = ["%H:%i", "%H:%i"]
        if q and q.strip():
            like_q = f"%{q.strip().lower()}%"
            query += " AND (LOWER(r.name) LIKE %s OR LOWER(r.cuisine_type) LIKE %s OR LOWER(hb.city) LIKE %s)"
            params.extend([like_q, like_q, like_q])
        if city:
            query += " AND LOWER(hb.city) LIKE %s"
            params.append(f"%{city.strip().lower()}%")
        query += " ORDER BY r.rating DESC"
        cur.execute(query, tuple(params))
        return {"restaurants": cur.fetchall()}


@router.get("/restaurants/{restaurant_id}")
def get_restaurant_detail(
    restaurant_id: int,
    reservation_date: Optional[str] = Query(default=None),
    time_slot: Optional[str] = Query(default=None),
):
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT r.*, TIME_FORMAT(r.opening_time, %s) AS open_str,
                   TIME_FORMAT(r.closing_time, %s) AS close_str,
                   CAST(r.avg_cost_for_two_inr AS DOUBLE) AS avg_cost_for_two_inr,
                   CAST(r.rating AS DOUBLE) AS rating,
                   hb.name AS branch_name, hb.city, hb.address, hb.property_type
            FROM restaurants r
            JOIN hotel_branches hb ON r.branch_id = hb.branch_id
            WHERE r.restaurant_id = %s
            """,
            ("%H:%i", "%H:%i", restaurant_id),
        )
        rest = cur.fetchone()
        if not rest:
            raise HTTPException(status_code=404, detail="Restaurant not found")

        cur.execute(
            "SELECT table_id, table_number, seating_capacity, location_zone FROM restaurant_tables WHERE restaurant_id = %s ORDER BY seating_capacity ASC, table_number ASC",
            (restaurant_id,),
        )
        tables = cur.fetchall()

        if reservation_date and time_slot:
            cur.execute(
                """
                SELECT table_id FROM table_reservations
                WHERE restaurant_id = %s AND reservation_date = %s AND time_slot = %s
                  AND status IN ('CONFIRMED', 'SEATED')
                """,
                (restaurant_id, reservation_date, time_slot),
            )
            booked_ids = {row["table_id"] for row in cur.fetchall()}
            for t in tables:
                t["is_available"] = t["table_id"] not in booked_ids
        else:
            for t in tables:
                t["is_available"] = True

    return {"restaurant": rest, "tables": tables}


@router.post("/reservations", dependencies=[Depends(rate_limit(10, 60, "dining_reservations"))])
def create_table_reservation(req: CreateTableReservationRequest, user: AuthUser = Depends(require_authenticated_guest)):
    guest_id = user.guest_id or req.guest_id
    with db_transaction() as cur:
        if req.guest_email and req.guest_name:
            email_clean = req.guest_email.strip().lower()
            cur.execute("SELECT guest_id FROM guests WHERE email = %s", (email_clean,))
            g_row = cur.fetchone()
            if g_row:
                guest_id = g_row["guest_id"]
            else:
                cur.execute(
                    "INSERT INTO guests (full_name, email, password_hash, phone, loyalty_tier) VALUES (%s, %s, NULL, %s, 'BRONZE')",
                    (req.guest_name.strip(), email_clean, (req.guest_phone or "+91-9000000000").strip()),
                )
                guest_id = cur.lastrowid

        cur.execute(
            """
            SELECT r.name AS restaurant_name, hb.address AS restaurant_address, hb.city
            FROM restaurants r
            JOIN hotel_branches hb ON r.branch_id = hb.branch_id
            WHERE r.restaurant_id = %s
            """,
            (req.restaurant_id,),
        )
        rest_info = cur.fetchone()
        if not rest_info:
            raise HTTPException(status_code=404, detail="Restaurant not found")

        if req.table_id is not None:
            cur.execute(
                """
                SELECT rt.table_id, rt.table_number, rt.seating_capacity, rt.location_zone
                FROM restaurant_tables rt
                WHERE rt.table_id = %s
                  AND rt.restaurant_id = %s
                  AND rt.seating_capacity >= %s
                  AND rt.table_id NOT IN (
                      SELECT tr.table_id
                      FROM table_reservations tr
                      WHERE tr.restaurant_id = %s
                        AND tr.reservation_date = %s
                        AND tr.time_slot = %s
                        AND tr.status IN ('CONFIRMED', 'SEATED')
                  )
                FOR UPDATE
                """,
                (req.table_id, req.restaurant_id, req.party_size, req.restaurant_id, req.reservation_date, req.time_slot),
            )
        else:
            cur.execute(
                """
                SELECT rt.table_id, rt.table_number, rt.seating_capacity, rt.location_zone
                FROM restaurant_tables rt
                WHERE rt.restaurant_id = %s
                  AND rt.seating_capacity >= %s
                  AND rt.table_id NOT IN (
                      SELECT tr.table_id
                      FROM table_reservations tr
                      WHERE tr.restaurant_id = %s
                        AND tr.reservation_date = %s
                        AND tr.time_slot = %s
                        AND tr.status IN ('CONFIRMED', 'SEATED')
                  )
                ORDER BY rt.seating_capacity ASC
                LIMIT 1
                FOR UPDATE
                """,
                (req.restaurant_id, req.party_size, req.restaurant_id, req.reservation_date, req.time_slot),
            )
        table = cur.fetchone()
        if not table:
            raise HTTPException(status_code=409, detail="Selected table is unavailable or too small for this party size")

        cur.execute(
            """
            INSERT INTO table_reservations
            (restaurant_id, table_id, guest_id, reservation_date, time_slot, party_size, status, special_requests)
            VALUES (%s, %s, %s, %s, %s, %s, 'CONFIRMED', %s)
            """,
            (
                req.restaurant_id, table["table_id"], guest_id,
                req.reservation_date, req.time_slot, req.party_size, req.special_requests,
            ),
        )
        res_id = cur.lastrowid

    res_code = f"SG-DIN-{datetime.now().year}-{res_id:06d}"
    return {
        "reservation_id": res_id,
        "reservation_code": res_code,
        "guest_id": guest_id,
        "restaurant_name": rest_info["restaurant_name"],
        "restaurant_address": f"{rest_info['restaurant_address']}, {rest_info['city']}",
        "reservation_date": req.reservation_date.isoformat(),
        "time_slot": req.time_slot,
        "party_size": req.party_size,
        "table_number": table["table_number"],
        "location_zone": table["location_zone"],
        "status": "CONFIRMED",
    }


@router.get("/reservations/my")
def get_my_reservations(guest_id: int = 1, user: AuthUser = Depends(require_authenticated_guest)):
    target_guest = user.guest_id or guest_id
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT tr.reservation_id,
                   CONCAT('SG-DIN-', YEAR(tr.created_at), '-', LPAD(tr.reservation_id, 6, '0')) AS reservation_code,
                   tr.reservation_date, tr.time_slot, tr.party_size,
                   tr.status, tr.special_requests,
                   r.name AS restaurant_name, r.cuisine_type,
                   hb.address AS restaurant_address, hb.city,
                   rt.table_number, rt.location_zone
            FROM table_reservations tr
            JOIN restaurants r ON tr.restaurant_id = r.restaurant_id
            JOIN hotel_branches hb ON r.branch_id = hb.branch_id
            JOIN restaurant_tables rt ON tr.table_id = rt.table_id
            WHERE tr.guest_id = %s
            ORDER BY tr.reservation_date DESC, tr.time_slot DESC
            LIMIT 25
            """,
            (target_guest,),
        )
        return {"reservations": cur.fetchall()}


@router.post("/reservations/{reservation_id}/cancel")
def cancel_table_reservation(reservation_id: int, user: AuthUser = Depends(require_authenticated_guest)):
    with db_transaction() as cur:
        cur.execute(
            "SELECT guest_id, status FROM table_reservations WHERE reservation_id = %s FOR UPDATE",
            (reservation_id,),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Table reservation not found")
        if user.guest_id is not None and row["guest_id"] != user.guest_id:
            raise HTTPException(status_code=403, detail="Cannot cancel another guest's reservation")
        if row["status"] in ("CANCELLED", "COMPLETED"):
            raise HTTPException(status_code=400, detail=f"Cannot cancel reservation with status {row['status']}")
        cur.execute("UPDATE table_reservations SET status = 'CANCELLED' WHERE reservation_id = %s", (reservation_id,))
    return {"reservation_id": reservation_id, "status": "CANCELLED"}


@router.get("/host-desk")
def get_host_desk_reservations(
    branch_id: int = Query(default=1),
    res_date: Optional[str] = Query(default=None),
    user: AuthUser = Depends(require_roles("FRONT_DESK", "DEPT_HEAD", "BRANCH_MANAGER", "CHAIN_ADMIN")),
):
    if user.role in ("FRONT_DESK", "DEPT_HEAD", "BRANCH_MANAGER") and user.branch_id != branch_id:
        raise HTTPException(status_code=403, detail="Access denied for another branch")
    target_date = res_date or date.today().isoformat()
    with db_readonly() as cur:
        cur.execute(
            "SELECT restaurant_id, name, cuisine_type FROM restaurants WHERE branch_id = %s LIMIT 1",
            (branch_id,),
        )
        rest = cur.fetchone()
        if not rest:
            return {"restaurant": None, "reservations": []}

        cur.execute(
            """
            SELECT tr.reservation_id,
                   CONCAT('SG-DIN-', YEAR(tr.created_at), '-', LPAD(tr.reservation_id, 6, '0')) AS reservation_code,
                   tr.reservation_date, tr.time_slot, tr.party_size, tr.status, tr.special_requests,
                   rt.table_number, rt.location_zone,
                   g.full_name AS guest_name, g.phone AS guest_phone, g.loyalty_tier
            FROM table_reservations tr
            JOIN restaurant_tables rt ON tr.table_id = rt.table_id
            JOIN guests g ON tr.guest_id = g.guest_id
            WHERE tr.restaurant_id = %s AND tr.reservation_date >= %s
            ORDER BY tr.reservation_date ASC, tr.time_slot ASC
            LIMIT 50
            """,
            (rest["restaurant_id"], target_date),
        )
        return {"restaurant": rest, "reservations": cur.fetchall()}


@router.patch("/reservations/{reservation_id}/status")
def update_host_desk_status(
    reservation_id: int,
    req: ReservationStatusUpdate,
    user: AuthUser = Depends(require_roles("FRONT_DESK", "DEPT_HEAD", "BRANCH_MANAGER", "CHAIN_ADMIN")),
):
    new_status = req.status.upper()
    if new_status not in ("CONFIRMED", "SEATED", "COMPLETED", "CANCELLED"):
        raise HTTPException(status_code=400, detail="Invalid reservation status")
    with db_transaction() as cur:
        cur.execute(
            """
            SELECT tr.reservation_id, r.branch_id
            FROM table_reservations tr
            JOIN restaurants r ON tr.restaurant_id = r.restaurant_id
            WHERE tr.reservation_id = %s
            """,
            (reservation_id,),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Reservation not found")
        if user.role in ("FRONT_DESK", "DEPT_HEAD", "BRANCH_MANAGER") and user.branch_id != row["branch_id"]:
            raise HTTPException(status_code=403, detail="Access denied for another branch")
        cur.execute("UPDATE table_reservations SET status = %s WHERE reservation_id = %s", (new_status, reservation_id))
    return {"reservation_id": reservation_id, "status": new_status}
