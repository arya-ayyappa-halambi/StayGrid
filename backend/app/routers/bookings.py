"""
Bookings router: ACID room booking with SELECT ... FOR UPDATE overlap prevention,
digital invoices, guest booking history, cancellations, and reviews.
"""

from datetime import date, datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from app.auth import AuthUser, get_current_user, require_authenticated_guest, require_roles
from app.database import db_readonly, db_transaction
from app.rate_limit import rate_limit
from app.security import hash_password

router = APIRouter(prefix="/api/bookings", tags=["bookings"])

LOYALTY_RATES = {"BRONZE": 0.0, "SILVER": 0.03, "GOLD": 0.05, "PLATINUM": 0.08}


def _sync_guest_loyalty_tier(cur, guest_id: int) -> tuple[str, float]:
    cur.execute(
        """
        SELECT COALESCE(SUM(i.grand_total_inr), 0) AS spend
        FROM bookings b
        JOIN invoices i ON b.booking_id = i.booking_id
        WHERE b.guest_id = %s AND b.status != 'CANCELLED'
        """,
        (guest_id,),
    )
    spend = float(cur.fetchone()["spend"] or 0)
    if spend >= 150000:
        new_tier = "PLATINUM"
    elif spend >= 75000:
        new_tier = "GOLD"
    elif spend >= 25000:
        new_tier = "SILVER"
    else:
        new_tier = "BRONZE"
    cur.execute(
        """
        UPDATE guests
        SET loyalty_tier = CASE
            WHEN FIELD(loyalty_tier, 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM') < FIELD(%s, 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM')
            THEN %s ELSE loyalty_tier END
        WHERE guest_id = %s
        """,
        (new_tier, new_tier, guest_id),
    )
    cur.execute("SELECT loyalty_tier FROM guests WHERE guest_id = %s", (guest_id,))
    row = cur.fetchone()
    return (row["loyalty_tier"] if row else new_tier), spend


class CreateBookingRequest(BaseModel):
    branch_id: int
    room_type_id: int
    check_in_date: date
    check_out_date: date
    num_guests: int = Field(ge=1, le=10)
    eco_stay_opted: bool = False
    guest_id: int = 1
    guest_name: Optional[str] = None
    guest_email: Optional[str] = None
    guest_phone: Optional[str] = None
    payment_method: str = "UPI"
    advance_method: str = "UPI"
    pay_at_hotel: bool = False


class WalkInBookingRequest(BaseModel):
    branch_id: int
    room_type_id: int
    check_in_date: date
    check_out_date: date
    num_guests: int = Field(ge=1, le=10)
    guest_name: str = Field(min_length=2, max_length=120)
    guest_email: str = Field(min_length=5, max_length=150)
    guest_phone: str = Field(min_length=7, max_length=20)
    booking_channel: str = "WALK_IN"
    payment_method: str = "CASH"
    check_in_now: bool = True


class CreateReviewRequest(BaseModel):
    booking_id: int
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=5, max_length=1000)


@router.post("", dependencies=[Depends(rate_limit(10, 60, "bookings"))])
def create_booking(req: CreateBookingRequest, user: AuthUser = Depends(require_authenticated_guest)):
    if req.check_out_date <= req.check_in_date:
        raise HTTPException(status_code=400, detail="check_out_date must be after check_in_date")

    nights = (req.check_out_date - req.check_in_date).days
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
            SELECT rt.type_name, rt.base_price_inr, rt.max_occupancy,
                   hb.name AS branch_name, hb.address AS branch_address, hb.city AS branch_city
            FROM room_types rt
            JOIN hotel_branches hb ON rt.branch_id = hb.branch_id
            WHERE rt.room_type_id = %s AND rt.branch_id = %s
            """,
            (req.room_type_id, req.branch_id),
        )
        rt = cur.fetchone()
        if not rt:
            raise HTTPException(status_code=404, detail="Room type not found for this branch")
        if req.num_guests > rt["max_occupancy"]:
            raise HTTPException(status_code=400, detail=f"Max occupancy for this room type is {rt['max_occupancy']}")

        cur.execute("SELECT full_name, email, phone, loyalty_tier FROM guests WHERE guest_id = %s", (guest_id,))
        guest_row = cur.fetchone()
        loyalty_tier = guest_row["loyalty_tier"] if guest_row else "BRONZE"

        # Lock available rooms for this room_type_id to prevent race conditions
        cur.execute(
            """
            SELECT r.room_id, r.room_number
            FROM rooms r
            WHERE r.branch_id = %s
              AND r.room_type_id = %s
              AND r.status != 'MAINTENANCE'
              AND r.room_id NOT IN (
                  SELECT b.room_id
                  FROM bookings b
                  WHERE b.status IN ('CONFIRMED', 'CHECKED_IN')
                    AND b.check_in_date < %s
                    AND b.check_out_date > %s
              )
            ORDER BY r.room_id ASC
            LIMIT 1
            FOR UPDATE
            """,
            (req.branch_id, req.room_type_id, req.check_out_date, req.check_in_date),
        )
        available_room = cur.fetchone()
        if not available_room:
            raise HTTPException(status_code=409, detail="No rooms available for the selected dates")

        base_price = float(rt["base_price_inr"])
        subtotal = round(base_price * nights, 2)
        eco_discount = round(subtotal * 0.08, 2) if req.eco_stay_opted else 0.0
        loyalty_rate = LOYALTY_RATES.get(loyalty_tier, 0.0)
        loyalty_discount = round(subtotal * loyalty_rate, 2)
        taxable = max(0.0, subtotal - eco_discount - loyalty_discount)
        tax = round(taxable * 0.12, 2)
        grand_total = round(taxable + tax, 2)

        cur.execute(
            """
            INSERT INTO bookings
            (guest_id, branch_id, room_id, check_in_date, check_out_date, num_guests, eco_stay_opted, total_amount_inr, status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'CONFIRMED')
            """,
            (
                guest_id, req.branch_id, available_room["room_id"],
                req.check_in_date, req.check_out_date, req.num_guests,
                req.eco_stay_opted, grand_total,
            ),
        )
        booking_id = cur.lastrowid

        is_pay_at_hotel = req.pay_at_hotel or req.payment_method == "PAY_AT_HOTEL"
        if is_pay_at_hotel:
            pay_status = "PARTIALLY_PAID"
            advance_paid = round(grand_total * 0.20, 2)
            balance_due = round(grand_total - advance_paid, 2)
            tx_type = "ADVANCE"
            method = req.advance_method if req.advance_method in ("UPI", "CARD") else "UPI"
        else:
            pay_status = "PAID"
            advance_paid = grand_total
            balance_due = 0.0
            tx_type = "SETTLEMENT"
            method = req.payment_method if req.payment_method in ("UPI", "CARD", "CASH", "NET_BANKING") else "UPI"

        cur.execute(
            """
            INSERT INTO invoices
            (booking_id, subtotal_inr, tax_inr, eco_discount_inr, loyalty_discount_inr, grand_total_inr, advance_paid_inr, balance_due_inr, payment_status)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (booking_id, subtotal, tax, eco_discount, loyalty_discount, grand_total, advance_paid, balance_due, pay_status),
        )
        invoice_id = cur.lastrowid

        cur.execute(
            """
            INSERT INTO payments (invoice_id, booking_id, amount_inr, payment_method, transaction_type)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (invoice_id, booking_id, advance_paid, method, tx_type),
        )
        updated_tier, _ = _sync_guest_loyalty_tier(cur, guest_id)

    booking_code = f"SG-{datetime.now().year}-{booking_id:06d}"
    return {
        "booking_id": booking_id,
        "booking_code": booking_code,
        "invoice_id": invoice_id,
        "guest_id": guest_id,
        "guest_name": guest_row["full_name"] if guest_row else (req.guest_name or "Guest"),
        "guest_email": guest_row["email"] if guest_row else (req.guest_email or ""),
        "guest_phone": guest_row["phone"] if guest_row else (req.guest_phone or ""),
        "hotel_name": rt["branch_name"],
        "hotel_address": f"{rt['branch_address']}, {rt['branch_city']}",
        "room_type_name": rt["type_name"],
        "room_number": available_room["room_number"],
        "check_in_date": req.check_in_date.isoformat(),
        "check_out_date": req.check_out_date.isoformat(),
        "nights": nights,
        "subtotal_inr": subtotal,
        "eco_discount_inr": eco_discount,
        "loyalty_discount_inr": loyalty_discount,
        "loyalty_tier": updated_tier,
        "tax_inr": tax,
        "grand_total_inr": grand_total,
        "advance_paid_inr": advance_paid,
        "balance_due_inr": balance_due,
        "payment_status": pay_status,
        "payment_method": method,
        "status": "CONFIRMED",
    }


@router.post("/walk-in")
def create_walk_in_booking(
    req: WalkInBookingRequest,
    user: AuthUser = Depends(require_roles("FRONT_DESK", "BRANCH_MANAGER")),
):
    if user.branch_id is not None and user.branch_id != req.branch_id:
        raise HTTPException(status_code=403, detail="Cannot create walk-in booking for another branch")
    if req.check_out_date <= req.check_in_date:
        raise HTTPException(status_code=400, detail="check_out_date must be after check_in_date")

    nights = (req.check_out_date - req.check_in_date).days
    email_clean = req.guest_email.strip().lower()
    channel = req.booking_channel if req.booking_channel in ("WALK_IN", "PHONE") else "WALK_IN"
    method = req.payment_method if req.payment_method in ("UPI", "CARD", "CASH", "NET_BANKING") else "CASH"

    with db_transaction() as cur:
        cur.execute("SELECT guest_id FROM guests WHERE email = %s", (email_clean,))
        g_row = cur.fetchone()
        if g_row:
            guest_id = g_row["guest_id"]
        else:
            cur.execute(
                "INSERT INTO guests (full_name, email, password_hash, phone, loyalty_tier) VALUES (%s, %s, %s, %s, 'BRONZE')",
                (req.guest_name.strip(), email_clean, hash_password("walkin123"), req.guest_phone.strip()),
            )
            guest_id = cur.lastrowid

        cur.execute(
            "SELECT base_price_inr FROM room_types WHERE room_type_id = %s AND branch_id = %s",
            (req.room_type_id, req.branch_id),
        )
        rt = cur.fetchone()
        if not rt:
            raise HTTPException(status_code=404, detail="Room type not found for this branch")

        cur.execute(
            """
            SELECT r.room_id, r.room_number
            FROM rooms r
            WHERE r.branch_id = %s
              AND r.room_type_id = %s
              AND r.status != 'MAINTENANCE'
              AND r.room_id NOT IN (
                  SELECT b.room_id FROM bookings b
                  WHERE b.status IN ('CONFIRMED', 'CHECKED_IN')
                    AND b.check_in_date < %s AND b.check_out_date > %s
              )
            ORDER BY r.room_id ASC LIMIT 1 FOR UPDATE
            """,
            (req.branch_id, req.room_type_id, req.check_out_date, req.check_in_date),
        )
        available_room = cur.fetchone()
        if not available_room:
            raise HTTPException(status_code=409, detail="No rooms available for walk-in dates")

        subtotal = round(float(rt["base_price_inr"]) * nights, 2)
        tax = round(subtotal * 0.12, 2)
        grand_total = round(subtotal + tax, 2)
        status = "CHECKED_IN" if req.check_in_now else "CONFIRMED"

        cur.execute(
            """
            INSERT INTO bookings
            (guest_id, branch_id, room_id, check_in_date, check_out_date, num_guests, eco_stay_opted, total_amount_inr, booking_channel, booked_by_staff_id, status)
            VALUES (%s, %s, %s, %s, %s, %s, FALSE, %s, %s, %s, %s)
            """,
            (
                guest_id, req.branch_id, available_room["room_id"],
                req.check_in_date, req.check_out_date, req.num_guests,
                grand_total, channel, user.staff_id, status,
            ),
        )
        booking_id = cur.lastrowid

        if req.check_in_now:
            cur.execute("UPDATE rooms SET status = 'OCCUPIED' WHERE room_id = %s", (available_room["room_id"],))

        cur.execute(
            """
            INSERT INTO invoices (booking_id, subtotal_inr, tax_inr, eco_discount_inr, grand_total_inr, payment_status)
            VALUES (%s, %s, %s, 0.00, %s, 'PAID')
            """,
            (booking_id, subtotal, tax, grand_total),
        )
        invoice_id = cur.lastrowid

        cur.execute(
            """
            INSERT INTO payments (invoice_id, booking_id, amount_inr, payment_method, transaction_type, recorded_by_staff_id)
            VALUES (%s, %s, %s, %s, 'SETTLEMENT', %s)
            """,
            (invoice_id, booking_id, grand_total, method, user.staff_id),
        )

    return {
        "booking_id": booking_id,
        "invoice_id": invoice_id,
        "room_number": available_room["room_number"],
        "grand_total_inr": grand_total,
        "payment_method": method,
        "status": status,
    }


@router.get("/my")
def get_my_bookings(guest_id: int = 1, user: AuthUser = Depends(require_authenticated_guest)):
    target_guest = user.guest_id or guest_id
    with db_readonly() as cur:
        cur.execute("SELECT full_name, email, phone, loyalty_tier FROM guests WHERE guest_id = %s", (target_guest,))
        g_info = cur.fetchone() or {"full_name": "Guest", "email": "", "phone": "", "loyalty_tier": "BRONZE"}
        cur.execute(
            """
            SELECT COALESCE(SUM(i.grand_total_inr), 0) AS spend
            FROM bookings b JOIN invoices i ON b.booking_id = i.booking_id
            WHERE b.guest_id = %s AND b.status != 'CANCELLED'
            """,
            (target_guest,),
        )
        lifetime_spend = float(cur.fetchone()["spend"] or 0)
        cur.execute(
            """
            SELECT b.booking_id,
                   CONCAT('SG-', YEAR(b.created_at), '-', LPAD(b.booking_id, 6, '0')) AS booking_code,
                   b.branch_id, hb.name AS branch_name, hb.address AS branch_address, hb.city,
                   r.room_number, rt.type_name,
                   b.check_in_date, b.check_out_date, b.num_guests, b.booking_channel,
                   b.eco_stay_opted, CAST(b.total_amount_inr AS DOUBLE) AS total_amount_inr,
                   b.status, b.created_at,
                   g.full_name AS guest_name, g.email AS guest_email, g.phone AS guest_phone,
                   i.invoice_id, CAST(i.subtotal_inr AS DOUBLE) AS subtotal_inr,
                   CAST(i.tax_inr AS DOUBLE) AS tax_inr,
                   CAST(i.eco_discount_inr AS DOUBLE) AS eco_discount_inr,
                   CAST(i.loyalty_discount_inr AS DOUBLE) AS loyalty_discount_inr,
                   CAST(i.grand_total_inr AS DOUBLE) AS grand_total_inr,
                   CAST(i.advance_paid_inr AS DOUBLE) AS advance_paid_inr,
                   CAST(i.balance_due_inr AS DOUBLE) AS balance_due_inr,
                   CAST(i.cancellation_fee_inr AS DOUBLE) AS cancellation_fee_inr,
                   CAST(i.refund_amount_inr AS DOUBLE) AS refund_amount_inr,
                   i.payment_status,
                   EXISTS(SELECT 1 FROM reviews rev WHERE rev.booking_id = b.booking_id) AS has_review
            FROM bookings b
            JOIN guests g ON b.guest_id = g.guest_id
            JOIN hotel_branches hb ON b.branch_id = hb.branch_id
            JOIN rooms r ON b.room_id = r.room_id
            JOIN room_types rt ON r.room_type_id = rt.room_type_id
            LEFT JOIN invoices i ON b.booking_id = i.booking_id
            WHERE b.guest_id = %s
            ORDER BY b.created_at DESC
            LIMIT 30
            """,
            (target_guest,),
        )
        rows = cur.fetchall()
        for row in rows:
            row["eco_stay_opted"] = bool(row["eco_stay_opted"])
            row["has_review"] = bool(row["has_review"])
    return {
        "guest": {
            "full_name": g_info["full_name"],
            "email": g_info["email"],
            "loyalty_tier": g_info["loyalty_tier"],
            "lifetime_spend_inr": lifetime_spend,
        },
        "bookings": rows,
    }


@router.get("/my-analytics")
def get_my_personal_analytics(user: AuthUser = Depends(require_authenticated_guest)):
    with db_readonly() as cur:
        cur.execute("SELECT loyalty_tier FROM guests WHERE guest_id = %s", (user.guest_id,))
        g_row = cur.fetchone()
        tier = g_row["loyalty_tier"] if g_row else "BRONZE"

        cur.execute(
            """
            SELECT
                COUNT(b.booking_id) AS total_stays,
                COALESCE(SUM(DATEDIFF(b.check_out_date, b.check_in_date)), 0) AS total_nights,
                ROUND(COALESCE(SUM(i.grand_total_inr), 0), 2) AS total_spend_inr,
                ROUND(COALESCE(SUM(i.eco_discount_inr + i.loyalty_discount_inr), 0), 2) AS total_savings_inr,
                COALESCE(SUM(CASE WHEN b.eco_stay_opted THEN DATEDIFF(b.check_out_date, b.check_in_date) * 140 ELSE 0 END), 0) AS water_saved_liters,
                COALESCE(SUM(CASE WHEN b.eco_stay_opted THEN DATEDIFF(b.check_out_date, b.check_in_date) * 8.5 ELSE 0 END), 0) AS energy_saved_kwh
            FROM bookings b
            JOIN invoices i ON b.booking_id = i.booking_id
            WHERE b.guest_id = %s AND b.status != 'CANCELLED'
            """,
            (user.guest_id,),
        )
        stay_stats = cur.fetchone()

        cur.execute(
            "SELECT COUNT(*) AS total_dining FROM table_reservations WHERE guest_id = %s AND status != 'CANCELLED'",
            (user.guest_id,),
        )
        total_dining = int(cur.fetchone()["total_dining"] or 0)

        cur.execute(
            """
            SELECT hb.city, COUNT(*) AS stays, ROUND(SUM(i.grand_total_inr), 2) AS spend_inr
            FROM bookings b
            JOIN hotel_branches hb ON b.branch_id = hb.branch_id
            JOIN invoices i ON b.booking_id = i.booking_id
            WHERE b.guest_id = %s AND b.status != 'CANCELLED'
            GROUP BY hb.city
            ORDER BY stays DESC, spend_inr DESC
            LIMIT 5
            """,
            (user.guest_id,),
        )
        city_breakdown = cur.fetchall()
        for c in city_breakdown:
            c["spend_inr"] = float(c["spend_inr"] or 0)

    spend = float(stay_stats["total_spend_inr"] or 0)
    if tier == "BRONZE":
        next_tier, next_threshold = "SILVER", 25000.0
    elif tier == "SILVER":
        next_tier, next_threshold = "GOLD", 75000.0
    elif tier == "GOLD":
        next_tier, next_threshold = "PLATINUM", 150000.0
    else:
        next_tier, next_threshold = "MAX_TIER", 150000.0

    progress_pct = min(100, round((spend / next_threshold) * 100, 1)) if next_threshold > 0 else 100
    amount_to_next = max(0.0, round(next_threshold - spend, 2)) if next_tier != "MAX_TIER" else 0.0

    return {
        "total_stays": int(stay_stats["total_stays"] or 0),
        "total_nights": int(stay_stats["total_nights"] or 0),
        "total_dining": total_dining,
        "total_spend_inr": spend,
        "total_savings_inr": float(stay_stats["total_savings_inr"] or 0),
        "water_saved_liters": float(stay_stats["water_saved_liters"] or 0),
        "energy_saved_kwh": float(stay_stats["energy_saved_kwh"] or 0),
        "loyalty_tier": tier,
        "next_tier": next_tier,
        "progress_pct": progress_pct,
        "amount_to_next_tier_inr": amount_to_next,
        "city_breakdown": city_breakdown,
    }


@router.get("/lookup")
def lookup_booking(code: Optional[str] = Query(default=None), email: Optional[str] = Query(default=None)):
    if not code and not email:
        raise HTTPException(status_code=400, detail="Provide booking code or email")
    with db_readonly() as cur:
        where_parts = []
        params: list = []
        if code:
            clean_code = code.strip().upper()
            where_parts.append("CONCAT('SG-', YEAR(b.created_at), '-', LPAD(b.booking_id, 6, '0')) = %s")
            params.append(clean_code)
        if email:
            where_parts.append("LOWER(g.email) = %s")
            params.append(email.strip().lower())

        cur.execute(
            f"""
            SELECT b.booking_id,
                   CONCAT('SG-', YEAR(b.created_at), '-', LPAD(b.booking_id, 6, '0')) AS booking_code,
                   b.branch_id, hb.name AS branch_name, hb.address AS branch_address, hb.city,
                   r.room_number, rt.type_name,
                   b.check_in_date, b.check_out_date, b.num_guests, b.booking_channel,
                   b.eco_stay_opted, CAST(b.total_amount_inr AS DOUBLE) AS total_amount_inr,
                   b.status, b.created_at,
                   g.full_name AS guest_name, g.email AS guest_email, g.phone AS guest_phone,
                   i.invoice_id, CAST(i.subtotal_inr AS DOUBLE) AS subtotal_inr,
                   CAST(i.tax_inr AS DOUBLE) AS tax_inr,
                   CAST(i.eco_discount_inr AS DOUBLE) AS eco_discount_inr,
                   CAST(i.loyalty_discount_inr AS DOUBLE) AS loyalty_discount_inr,
                   CAST(i.grand_total_inr AS DOUBLE) AS grand_total_inr,
                   CAST(i.advance_paid_inr AS DOUBLE) AS advance_paid_inr,
                   CAST(i.balance_due_inr AS DOUBLE) AS balance_due_inr,
                   CAST(i.cancellation_fee_inr AS DOUBLE) AS cancellation_fee_inr,
                   CAST(i.refund_amount_inr AS DOUBLE) AS refund_amount_inr,
                   i.payment_status,
                   EXISTS(SELECT 1 FROM reviews rev WHERE rev.booking_id = b.booking_id) AS has_review
            FROM bookings b
            JOIN guests g ON b.guest_id = g.guest_id
            JOIN hotel_branches hb ON b.branch_id = hb.branch_id
            JOIN rooms r ON b.room_id = r.room_id
            JOIN room_types rt ON r.room_type_id = rt.room_type_id
            LEFT JOIN invoices i ON b.booking_id = i.booking_id
            WHERE {" AND ".join(where_parts)}
            ORDER BY b.created_at DESC
            LIMIT 10
            """,
            tuple(params),
        )
        rows = cur.fetchall()
        for row in rows:
            row["eco_stay_opted"] = bool(row["eco_stay_opted"])
            row["has_review"] = bool(row["has_review"])
    return {"bookings": rows}


@router.post("/{booking_id}/cancel")
def cancel_booking(booking_id: int, user: AuthUser = Depends(require_authenticated_guest)):
    with db_transaction() as cur:
        cur.execute(
            """
            SELECT b.guest_id, b.check_in_date, b.status,
                   i.invoice_id, CAST(i.grand_total_inr AS DOUBLE) AS grand_total_inr,
                   CAST(i.advance_paid_inr AS DOUBLE) AS advance_paid_inr,
                   i.payment_status
            FROM bookings b
            JOIN invoices i ON b.booking_id = i.booking_id
            WHERE b.booking_id = %s
            FOR UPDATE
            """,
            (booking_id,),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Booking not found")
        if user.role != "GUEST":
            raise HTTPException(status_code=403, detail="Only guests can cancel via customer portal")
        if user.guest_id is not None and row["guest_id"] != user.guest_id:
            raise HTTPException(status_code=403, detail="Cannot cancel another guest's booking")
        if row["status"] in ("CANCELLED", "CHECKED_OUT"):
            raise HTTPException(status_code=400, detail=f"Cannot cancel booking with status {row['status']}")

        days_until_checkin = (row["check_in_date"] - date.today()).days
        paid_so_far = float(row["advance_paid_inr"]) if row["advance_paid_inr"] > 0 else float(row["grand_total_inr"])
        if days_until_checkin >= 2:
            policy_tier = "FREE_48H_PLUS"
            cancellation_fee = 0.0
        else:
            policy_tier = "LATE_25_PCT_FEE"
            cancellation_fee = round(min(paid_so_far, float(row["grand_total_inr"]) * 0.25), 2)

        refund_amount = round(max(0.0, paid_so_far - cancellation_fee), 2)

        cur.execute("UPDATE bookings SET status = 'CANCELLED' WHERE booking_id = %s", (booking_id,))
        cur.execute(
            """
            UPDATE invoices
            SET cancellation_fee_inr = %s,
                refund_amount_inr = %s,
                balance_due_inr = 0.00,
                payment_status = 'REFUNDED'
            WHERE invoice_id = %s
            """,
            (cancellation_fee, refund_amount, row["invoice_id"]),
        )
        if refund_amount > 0:
            cur.execute(
                """
                INSERT INTO payments (invoice_id, booking_id, amount_inr, payment_method, transaction_type)
                VALUES (%s, %s, %s, 'UPI', 'REFUND')
                """,
                (row["invoice_id"], booking_id, refund_amount),
            )

    return {
        "booking_id": booking_id,
        "status": "CANCELLED",
        "payment_status": "REFUNDED",
        "policy_tier": policy_tier,
        "cancellation_fee_inr": cancellation_fee,
        "refund_amount_inr": refund_amount,
    }


@router.post("/reviews")
def submit_review(req: CreateReviewRequest, user: AuthUser = Depends(require_authenticated_guest)):
    with db_transaction() as cur:
        cur.execute("SELECT guest_id, branch_id, status FROM bookings WHERE booking_id = %s", (req.booking_id,))
        bk = cur.fetchone()
        if not bk:
            raise HTTPException(status_code=404, detail="Booking not found")
        if user.guest_id is not None and bk["guest_id"] != user.guest_id:
            raise HTTPException(status_code=403, detail="Cannot review another guest's booking")
        cur.execute("SELECT review_id FROM reviews WHERE booking_id = %s", (req.booking_id,))
        if cur.fetchone():
            raise HTTPException(status_code=409, detail="Review already submitted for this booking")

        cur.execute(
            "INSERT INTO reviews (guest_id, branch_id, booking_id, rating, comment) VALUES (%s, %s, %s, %s, %s)",
            (bk["guest_id"], bk["branch_id"], req.booking_id, req.rating, req.comment),
        )
        review_id = cur.lastrowid
    return {"review_id": review_id, "status": "PUBLISHED"}
