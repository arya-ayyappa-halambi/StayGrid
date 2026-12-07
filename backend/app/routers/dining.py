"""
Dining router: Restaurant discovery, table availability by time slot,
capacity-validated table reservations, and guest dining history.
"""

from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from app.auth import AuthUser, get_current_user
from app.database import db_readonly, db_transaction

router = APIRouter(prefix="/api/dining", tags=["dining"])


class CreateTableReservationRequest(BaseModel):
    restaurant_id: int
    reservation_date: date
    time_slot: str
    party_size: int = Field(ge=1, le=20)
    special_requests: Optional[str] = None
    guest_id: int = 1
    guest_name: Optional[str] = None
    guest_email: Optional[str] = None
    guest_phone: Optional[str] = None


@router.get("/restaurants")
def list_restaurants(city: Optional[str] = Query(default=None)):
    with db_readonly() as cur:
        query = """
            SELECT r.restaurant_id, r.branch_id, r.name, r.cuisine_type,
                   CAST(r.avg_cost_for_two_inr AS DOUBLE) AS avg_cost_for_two_inr,
                   TIME_FORMAT(r.opening_time, %s) AS opening_time,
                   TIME_FORMAT(r.closing_time, %s) AS closing_time,
                   r.total_tables, r.total_capacity,
                   CAST(r.rating AS DOUBLE) AS rating, r.image_url,
                   hb.name AS branch_name, hb.city,
                   CAST(hb.latitude AS DOUBLE) AS latitude,
                   CAST(hb.longitude AS DOUBLE) AS longitude
            FROM restaurants r
            JOIN hotel_branches hb ON r.branch_id = hb.branch_id
        """
        params: list = ["%H:%i", "%H:%i"]
        if city:
            query += " WHERE LOWER(hb.city) LIKE %s"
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
                   hb.name AS branch_name, hb.city, hb.address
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
            "SELECT table_id, table_number, seating_capacity, location_zone FROM restaurant_tables WHERE restaurant_id = %s ORDER BY seating_capacity ASC",
            ("%H:%i", "%H:%i", restaurant_id),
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


@router.post("/reservations")
def create_table_reservation(req: CreateTableReservationRequest, user: AuthUser = Depends(get_current_user)):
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
            raise HTTPException(status_code=409, detail="No table available for this party size and time slot")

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

    return {
        "reservation_id": res_id,
        "table_number": table["table_number"],
        "location_zone": table["location_zone"],
        "status": "CONFIRMED",
    }


@router.get("/reservations/my")
def get_my_reservations(guest_id: int = 1, user: AuthUser = Depends(get_current_user)):
    target_guest = user.guest_id or guest_id
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT tr.reservation_id, tr.reservation_date, tr.time_slot, tr.party_size,
                   tr.status, tr.special_requests,
                   r.name AS restaurant_name, r.cuisine_type,
                   hb.city, rt.table_number, rt.location_zone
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
def cancel_table_reservation(reservation_id: int, user: AuthUser = Depends(get_current_user)):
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
