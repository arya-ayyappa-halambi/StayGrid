"""
Internal ERP Operations router:
- Front Desk Gantt Room Timeline + Check-In / Check-Out (triggers room status & housekeeping task)
- Department Operations (Housekeeping, F&B, Maintenance tasks & staff)
- Branch Manager Panel (Room pricing & department budgets)
"""

from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, field_validator
from app.auth import AuthUser, require_roles
from app.database import db_readonly, db_transaction
from app.security import hash_password
from app.validators import validate_email_str, validate_strong_password

router = APIRouter(prefix="/api/operations", tags=["operations"])

ERP_ROLES = ("STAFF", "DEPT_HEAD", "FRONT_DESK", "BRANCH_MANAGER", "CHAIN_ADMIN", "PLATFORM_ADMIN")
FRONT_DESK_ROLES = ("FRONT_DESK", "BRANCH_MANAGER")
HR_ROLES = ("DEPT_HEAD", "BRANCH_MANAGER", "CHAIN_ADMIN", "PLATFORM_ADMIN")
MANAGER_ROLES = ("BRANCH_MANAGER", "CHAIN_ADMIN", "PLATFORM_ADMIN")


def _enforce_branch_scope(user: AuthUser, branch_id: int) -> None:
    if user.role == "PLATFORM_ADMIN":
        return
    if user.role == "CHAIN_ADMIN":
        if user.chain_id is not None:
            with db_readonly() as cur:
                cur.execute("SELECT chain_id FROM hotel_branches WHERE branch_id = %s", (branch_id,))
                row = cur.fetchone()
                if not row or row["chain_id"] != user.chain_id:
                    raise HTTPException(status_code=403, detail="Access denied for another hotel chain")
        return
    if user.branch_id is not None and user.branch_id != branch_id:
        raise HTTPException(status_code=403, detail="Access denied for another hotel branch")


class TaskCreateRequest(BaseModel):
    branch_id: int
    room_id: Optional[int] = None
    dept_id: int
    assigned_staff_id: Optional[int] = None
    task_type: str
    priority: str = "MEDIUM"
    notes: Optional[str] = None


class TaskStatusUpdate(BaseModel):
    status: str


class RoomPriceUpdate(BaseModel):
    base_price_inr: float = Field(gt=0)


@router.get("/timeline")
def get_front_desk_timeline(
    branch_id: int = Query(default=1),
    user: AuthUser = Depends(require_roles(*ERP_ROLES)),
):
    _enforce_branch_scope(user, branch_id)
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT r.room_id, r.room_number, r.floor_num, r.status AS room_status,
                   rt.type_name, CAST(rt.base_price_inr AS DOUBLE) AS base_price_inr
            FROM rooms r
            JOIN room_types rt ON r.room_type_id = rt.room_type_id
            WHERE r.branch_id = %s
            ORDER BY r.room_number ASC
            """,
            (branch_id,),
        )
        rooms = cur.fetchall()

        cur.execute(
            """
            SELECT b.booking_id,
                   CONCAT('SG-', YEAR(b.created_at), '-', LPAD(b.booking_id, 6, '0')) AS booking_code,
                   b.room_id, b.check_in_date, b.check_out_date,
                   b.status, b.eco_stay_opted, b.booking_channel,
                   g.full_name AS guest_name, g.phone AS guest_phone, g.loyalty_tier,
                   CAST(i.grand_total_inr AS DOUBLE) AS grand_total_inr,
                   CAST(i.balance_due_inr AS DOUBLE) AS balance_due_inr,
                   i.payment_status
            FROM bookings b
            JOIN guests g ON b.guest_id = g.guest_id
            LEFT JOIN invoices i ON b.booking_id = i.booking_id
            WHERE b.branch_id = %s
              AND b.status IN ('CONFIRMED', 'CHECKED_IN')
              AND b.check_out_date >= CURDATE() - INTERVAL 3 DAY
              AND b.check_in_date <= CURDATE() + INTERVAL 14 DAY
            ORDER BY b.check_in_date ASC
            """,
            (branch_id,),
        )
        bookings = cur.fetchall()
        for b in bookings:
            b["eco_stay_opted"] = bool(b["eco_stay_opted"])

    return {"rooms": rooms, "bookings": bookings}


@router.post("/bookings/{booking_id}/check-in")
def check_in_booking(booking_id: int, user: AuthUser = Depends(require_roles("FRONT_DESK", "BRANCH_MANAGER"))):
    with db_transaction() as cur:
        cur.execute("SELECT branch_id, status FROM bookings WHERE booking_id = %s FOR UPDATE", (booking_id,))
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Booking not found")
        _enforce_branch_scope(user, row["branch_id"])
        if row["status"] != "CONFIRMED":
            raise HTTPException(status_code=400, detail=f"Booking must be CONFIRMED to check in (current: {row['status']})")
        cur.execute("UPDATE bookings SET status = 'CHECKED_IN' WHERE booking_id = %s", (booking_id,))
    return {"booking_id": booking_id, "status": "CHECKED_IN"}


@router.post("/bookings/{booking_id}/check-out")
def check_out_booking(booking_id: int, user: AuthUser = Depends(require_roles("FRONT_DESK", "BRANCH_MANAGER"))):
    with db_transaction() as cur:
        cur.execute("SELECT branch_id, status, check_out_date FROM bookings WHERE booking_id = %s FOR UPDATE", (booking_id,))
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Booking not found")
        _enforce_branch_scope(user, row["branch_id"])
        if row["status"] != "CHECKED_IN":
            raise HTTPException(status_code=400, detail=f"Booking must be CHECKED_IN to check out (current: {row['status']})")
        cur.execute(
            """
            UPDATE bookings
            SET status = 'CHECKED_OUT',
                check_out_date = CASE WHEN check_out_date > CURDATE() AND CURDATE() > check_in_date THEN CURDATE() ELSE check_out_date END
            WHERE booking_id = %s
            """,
            (booking_id,),
        )
    return {"booking_id": booking_id, "status": "CHECKED_OUT"}


@router.get("/departments")
def get_departments_and_staff(
    branch_id: int = Query(default=1),
    include_terminated: bool = Query(default=False),
    user: AuthUser = Depends(require_roles(*HR_ROLES)),
):
    _enforce_branch_scope(user, branch_id)
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT d.dept_id, d.name, d.dept_type, CAST(d.budget_inr AS DOUBLE) AS budget_inr,
                   COUNT(s.staff_id) AS staff_count
            FROM departments d
            LEFT JOIN staff s ON d.dept_id = s.dept_id AND s.employment_status != 'TERMINATED'
            WHERE d.branch_id = %s
            GROUP BY d.dept_id
            ORDER BY d.dept_id ASC
            """,
            (branch_id,),
        )
        departments = cur.fetchall()

        status_filter = "" if include_terminated else "AND s.employment_status != 'TERMINATED'"
        params: list = ["%H:%i", "%H:%i", branch_id]

        cur.execute(
            f"""
            SELECT s.staff_id, s.full_name, s.email, s.role, s.employment_status, s.dept_id,
                   d.name AS dept_name, TIME_FORMAT(s.shift_start, %s) AS shift_start,
                   TIME_FORMAT(s.shift_end, %s) AS shift_end,
                   CAST(s.salary_inr AS DOUBLE) AS salary_inr
            FROM staff s
            JOIN departments d ON s.dept_id = d.dept_id
            WHERE s.branch_id = %s AND s.role != 'PLATFORM_ADMIN' {status_filter}
            ORDER BY s.employment_status ASC, s.role ASC, s.full_name ASC
            """,
            tuple(params),
        )
        staff = cur.fetchall()

    return {"departments": departments, "staff": staff}


@router.get("/tasks")
def list_service_tasks(
    branch_id: int = Query(default=1),
    user: AuthUser = Depends(require_roles(*ERP_ROLES)),
):
    _enforce_branch_scope(user, branch_id)
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT st.task_id, st.branch_id, st.room_id, r.room_number,
                   st.dept_id, d.name AS dept_name, st.assigned_staff_id,
                   s.full_name AS assigned_staff_name,
                   st.task_type, st.priority, st.status, st.notes, st.created_at
            FROM service_tasks st
            JOIN departments d ON st.dept_id = d.dept_id
            LEFT JOIN rooms r ON st.room_id = r.room_id
            LEFT JOIN staff s ON st.assigned_staff_id = s.staff_id
            WHERE st.branch_id = %s
            ORDER BY FIELD(st.status, 'PENDING', 'IN_PROGRESS', 'COMPLETED'), st.created_at DESC
            LIMIT 50
            """,
            (branch_id,),
        )
        return {"tasks": cur.fetchall()}


@router.post("/tasks")
def create_service_task(req: TaskCreateRequest, user: AuthUser = Depends(require_roles(*ERP_ROLES))):
    with db_transaction() as cur:
        cur.execute(
            """
            INSERT INTO service_tasks (branch_id, room_id, dept_id, assigned_staff_id, task_type, priority, status, notes)
            VALUES (%s, %s, %s, %s, %s, %s, 'PENDING', %s)
            """,
            (req.branch_id, req.room_id, req.dept_id, req.assigned_staff_id, req.task_type, req.priority, req.notes),
        )
        return {"task_id": cur.lastrowid, "status": "PENDING"}


@router.patch("/tasks/{task_id}")
def update_task_status(task_id: int, req: TaskStatusUpdate, user: AuthUser = Depends(require_roles(*ERP_ROLES))):
    if req.status not in ("PENDING", "IN_PROGRESS", "COMPLETED"):
        raise HTTPException(status_code=400, detail="Invalid task status")
    with db_transaction() as cur:
        cur.execute(
            """
            UPDATE service_tasks
            SET status = %s,
                completed_at = CASE WHEN %s = 'COMPLETED' THEN CURRENT_TIMESTAMP ELSE NULL END
            WHERE task_id = %s
            """,
            (req.status, req.status, task_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Task not found")
    return {"task_id": task_id, "status": req.status}


@router.get("/room-types")
def get_branch_room_types(
    branch_id: int = Query(default=1),
    user: AuthUser = Depends(require_roles(*MANAGER_ROLES)),
):
    _enforce_branch_scope(user, branch_id)
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT rt.room_type_id, rt.branch_id, rt.type_name,
                   CAST(rt.base_price_inr AS DOUBLE) AS base_price_inr,
                   rt.max_occupancy, rt.size_sqft,
                   COUNT(r.room_id) AS total_rooms
            FROM room_types rt
            LEFT JOIN rooms r ON rt.room_type_id = r.room_type_id
            WHERE rt.branch_id = %s
            GROUP BY rt.room_type_id
            ORDER BY rt.base_price_inr ASC
            """,
            (branch_id,),
        )
        return {"room_types": cur.fetchall()}


class RoomTypeCreateRequest(BaseModel):
    branch_id: int
    type_name: str = Field(min_length=2, max_length=120)
    base_price_inr: float = Field(ge=500, le=500000)
    max_occupancy: int = Field(default=2, ge=1, le=10)
    size_sqft: int = Field(default=350, ge=100, le=10000)
    rooms_count: int = Field(default=1, ge=1, le=50)


class AddRoomsRequest(BaseModel):
    count: int = Field(default=1, ge=1, le=50)


def _generate_unique_room_numbers(cur, branch_id: int, count: int) -> list[str]:
    cur.execute("SELECT room_number FROM rooms WHERE branch_id = %s", (branch_id,))
    existing = {str(r["room_number"]) for r in cur.fetchall()}
    numeric_vals = [int(n) for n in existing if n.isdigit()]
    candidate = max(numeric_vals) + 1 if numeric_vals else 101
    created = []
    while len(created) < count:
        if str(candidate) not in existing:
            created.append(str(candidate))
            existing.add(str(candidate))
        candidate += 1
    return created


@router.post("/room-types")
def create_room_type_with_rooms(
    req: RoomTypeCreateRequest,
    user: AuthUser = Depends(require_roles(*MANAGER_ROLES)),
):
    import json

    _enforce_branch_scope(user, req.branch_id)
    with db_transaction() as cur:
        cur.execute(
            """
            INSERT INTO room_types (branch_id, type_name, base_price_inr, max_occupancy, amenities_json, size_sqft)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (
                req.branch_id,
                req.type_name.strip(),
                req.base_price_inr,
                req.max_occupancy,
                json.dumps(["Wi-Fi", "AC", "Smart TV", "Rain Shower"]),
                req.size_sqft,
            ),
        )
        rt_id = cur.lastrowid
        room_nums = _generate_unique_room_numbers(cur, req.branch_id, req.rooms_count)
        for rn in room_nums:
            floor_num = max(1, int(rn) // 100) if rn.isdigit() else 1
            cur.execute(
                "INSERT INTO rooms (branch_id, room_type_id, room_number, floor_num, status) VALUES (%s, %s, %s, %s, 'AVAILABLE')",
                (req.branch_id, rt_id, rn, floor_num),
            )
    return {
        "room_type_id": rt_id,
        "type_name": req.type_name.strip(),
        "rooms_created": len(room_nums),
        "room_numbers": room_nums,
    }


@router.post("/room-types/{room_type_id}/rooms")
def add_rooms_to_type(
    room_type_id: int,
    req: AddRoomsRequest,
    user: AuthUser = Depends(require_roles(*MANAGER_ROLES)),
):
    with db_transaction() as cur:
        cur.execute("SELECT branch_id, type_name FROM room_types WHERE room_type_id = %s", (room_type_id,))
        rt_row = cur.fetchone()
        if not rt_row:
            raise HTTPException(status_code=404, detail="Room type not found")
        _enforce_branch_scope(user, rt_row["branch_id"])
        room_nums = _generate_unique_room_numbers(cur, rt_row["branch_id"], req.count)
        for rn in room_nums:
            floor_num = max(1, int(rn) // 100) if rn.isdigit() else 1
            cur.execute(
                "INSERT INTO rooms (branch_id, room_type_id, room_number, floor_num, status) VALUES (%s, %s, %s, %s, 'AVAILABLE')",
                (rt_row["branch_id"], room_type_id, rn, floor_num),
            )
    return {
        "room_type_id": room_type_id,
        "type_name": rt_row["type_name"],
        "rooms_added": len(room_nums),
        "room_numbers": room_nums,
    }


@router.patch("/room-types/{room_type_id}/price")
def update_room_type_price(
    room_type_id: int,
    req: RoomPriceUpdate,
    user: AuthUser = Depends(require_roles(*MANAGER_ROLES)),
):
    with db_transaction() as cur:
        cur.execute("SELECT branch_id FROM room_types WHERE room_type_id = %s", (room_type_id,))
        rt_row = cur.fetchone()
        if not rt_row:
            raise HTTPException(status_code=404, detail="Room type not found")
        _enforce_branch_scope(user, rt_row["branch_id"])
        cur.execute(
            "UPDATE room_types SET base_price_inr = %s WHERE room_type_id = %s",
            (req.base_price_inr, room_type_id),
        )
    return {"room_type_id": room_type_id, "base_price_inr": req.base_price_inr}


@router.get("/branches")
def list_all_branches(user: AuthUser = Depends(require_roles(*ERP_ROLES))):
    with db_readonly() as cur:
        if user.role == "CHAIN_ADMIN" and user.chain_id is not None:
            cur.execute(
                "SELECT branch_id, chain_id, name, city, property_type FROM hotel_branches WHERE chain_id = %s ORDER BY branch_id ASC",
                (user.chain_id,),
            )
        elif user.role == "PLATFORM_ADMIN":
            cur.execute("SELECT branch_id, chain_id, name, city, property_type FROM hotel_branches ORDER BY branch_id ASC")
        else:
            cur.execute(
                "SELECT branch_id, chain_id, name, city, property_type FROM hotel_branches WHERE branch_id = %s ORDER BY branch_id ASC",
                (user.branch_id or 1,),
            )
        branches = cur.fetchall()
        cur.execute(
            "SELECT room_type_id, branch_id, type_name, CAST(base_price_inr AS DOUBLE) AS base_price_inr FROM room_types ORDER BY branch_id, base_price_inr"
        )
        room_types = cur.fetchall()
    return {"branches": branches, "room_types": room_types}


@router.get("/ledger")
def get_cash_flow_ledger(
    branch_id: Optional[int] = Query(default=None),
    payment_method: Optional[str] = Query(default=None),
    user: AuthUser = Depends(require_roles("FRONT_DESK", "BRANCH_MANAGER", "CHAIN_ADMIN", "PLATFORM_ADMIN")),
):
    if branch_id is not None:
        _enforce_branch_scope(user, branch_id)
    with db_readonly() as cur:
        where_clauses = ["1=1"]
        params: list = []
        if branch_id is not None:
            where_clauses.append("b.branch_id = %s")
            params.append(branch_id)
        if payment_method:
            where_clauses.append("p.payment_method = %s")
            params.append(payment_method)
        where_sql = " AND ".join(where_clauses)

        cur.execute(
            f"""
            SELECT
                COALESCE(SUM(CASE WHEN p.payment_method = 'CASH' AND p.transaction_type != 'REFUND' THEN p.amount_inr ELSE 0 END), 0) AS cash_collected_inr,
                COALESCE(SUM(CASE WHEN p.payment_method IN ('UPI', 'CARD', 'NET_BANKING') AND p.transaction_type != 'REFUND' THEN p.amount_inr ELSE 0 END), 0) AS digital_revenue_inr,
                COALESCE(SUM(CASE WHEN p.transaction_type = 'REFUND' THEN p.amount_inr ELSE 0 END), 0) AS refunds_inr,
                (SELECT COALESCE(SUM(i2.balance_due_inr), 0)
                 FROM invoices i2
                 JOIN bookings b2 ON i2.booking_id = b2.booking_id
                 WHERE i2.payment_status IN ('PENDING', 'PARTIALLY_PAID') AND (%s IS NULL OR b2.branch_id = %s)) AS pending_settlements_inr
            FROM payments p
            JOIN bookings b ON p.booking_id = b.booking_id
            WHERE {where_sql}
            """,
            tuple([branch_id, branch_id] + params),
        )
        summary = cur.fetchone()
        for k in summary:
            summary[k] = float(summary[k] or 0)

        cur.execute(
            f"""
            SELECT p.payment_id, p.invoice_id, p.booking_id,
                   CAST(p.amount_inr AS DOUBLE) AS amount_inr,
                   p.payment_method, p.transaction_type, p.paid_at,
                   b.branch_id, hb.name AS branch_name, b.booking_channel,
                   g.full_name AS guest_name,
                   i.payment_status AS invoice_status,
                   CAST(i.balance_due_inr AS DOUBLE) AS balance_due_inr
            FROM payments p
            JOIN invoices i ON p.invoice_id = i.invoice_id
            JOIN bookings b ON p.booking_id = b.booking_id
            JOIN hotel_branches hb ON b.branch_id = hb.branch_id
            JOIN guests g ON b.guest_id = g.guest_id
            WHERE {where_sql}
            ORDER BY p.paid_at DESC, p.payment_id DESC
            LIMIT 60
            """,
            tuple(params),
        )
        transactions = cur.fetchall()

    return {"summary": summary, "transactions": transactions}


class SettleInvoiceRequest(BaseModel):
    payment_method: str = "CASH"


@router.post("/invoices/{invoice_id}/settle")
def settle_invoice_balance(
    invoice_id: int,
    req: SettleInvoiceRequest,
    user: AuthUser = Depends(require_roles(*ERP_ROLES)),
):
    method = req.payment_method if req.payment_method in ("CASH", "UPI", "CARD", "NET_BANKING") else "CASH"
    with db_transaction() as cur:
        cur.execute(
            "SELECT invoice_id, booking_id, CAST(balance_due_inr AS DOUBLE) AS balance_due_inr, CAST(grand_total_inr AS DOUBLE) AS grand_total_inr, payment_status FROM invoices WHERE invoice_id = %s FOR UPDATE",
            (invoice_id,),
        )
        inv = cur.fetchone()
        if not inv:
            raise HTTPException(status_code=404, detail="Invoice not found")
        if inv["payment_status"] == "PAID" or inv["balance_due_inr"] <= 0:
            raise HTTPException(status_code=400, detail="Invoice is already fully paid")

        balance = float(inv["balance_due_inr"])
        cur.execute(
            "INSERT INTO payments (invoice_id, booking_id, amount_inr, payment_method, transaction_type, recorded_by_staff_id) VALUES (%s, %s, %s, %s, 'SETTLEMENT', %s)",
            (invoice_id, inv["booking_id"], balance, method, user.staff_id),
        )
        cur.execute(
            "UPDATE invoices SET advance_paid_inr = grand_total_inr, balance_due_inr = 0.00, payment_status = 'PAID' WHERE invoice_id = %s",
            (invoice_id,),
        )
    return {"invoice_id": invoice_id, "settled_amount_inr": balance, "payment_status": "PAID"}


class HireStaffRequest(BaseModel):
    branch_id: int
    dept_id: int
    full_name: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=150)
    password: str = Field(min_length=8, max_length=100)
    role: str = "STAFF"
    shift_start: str = "09:00:00"
    shift_end: str = "18:00:00"
    salary_inr: float = Field(gt=0, default=32000.0)

    @field_validator("email")
    @classmethod
    def _v_email(cls, v: str) -> str:
        return validate_email_str(v)

    @field_validator("password")
    @classmethod
    def _v_pw(cls, v: str) -> str:
        return validate_strong_password(v)


@router.post("/staff")
def hire_staff_member(
    req: HireStaffRequest,
    user: AuthUser = Depends(require_roles(*HR_ROLES)),
):
    _enforce_branch_scope(user, req.branch_id)
    role = req.role.upper()
    if role not in ("STAFF", "DEPT_HEAD", "FRONT_DESK", "BRANCH_MANAGER", "CHAIN_ADMIN", "PLATFORM_ADMIN"):
        raise HTTPException(status_code=400, detail="Invalid staff role")
    if user.role == "DEPT_HEAD" and role not in ("STAFF", "FRONT_DESK"):
        raise HTTPException(status_code=403, detail="Department Heads (HR) can only hire FRONT_DESK or STAFF")
    if user.role == "BRANCH_MANAGER" and role in ("BRANCH_MANAGER", "CHAIN_ADMIN", "PLATFORM_ADMIN"):
        raise HTTPException(status_code=403, detail="Branch Managers can only hire FRONT_DESK, DEPT_HEAD, or STAFF")
    if user.role == "CHAIN_ADMIN" and role in ("CHAIN_ADMIN", "PLATFORM_ADMIN"):
        raise HTTPException(status_code=403, detail="Chain Admins cannot hire Platform or Chain Admins")

    with db_transaction() as cur:
        cur.execute("SELECT staff_id FROM staff WHERE email = %s", (req.email,))
        if cur.fetchone():
            raise HTTPException(status_code=409, detail="Staff email already exists")
        cur.execute("SELECT chain_id FROM hotel_branches WHERE branch_id = %s", (req.branch_id,))
        b_row = cur.fetchone()
        chain_id = b_row["chain_id"] if b_row else None

        cur.execute(
            """
            INSERT INTO staff (chain_id, branch_id, dept_id, full_name, email, password_hash, role, shift_start, shift_end, salary_inr)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                chain_id, req.branch_id, req.dept_id, req.full_name.strip(), req.email,
                hash_password(req.password), role, req.shift_start, req.shift_end, req.salary_inr,
            ),
        )
        return {"staff_id": cur.lastrowid, "email": req.email, "role": role, "branch_id": req.branch_id}


@router.get("/rooms/available")
def get_available_rooms(
    branch_id: int = Query(...),
    check_in: str = Query(...),
    check_out: str = Query(...),
    user: AuthUser = Depends(require_roles(*ERP_ROLES)),
):
    _enforce_branch_scope(user, branch_id)
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT r.room_id, r.room_number, r.room_type_id, rt.type_name,
                   CAST(rt.base_price_inr AS DOUBLE) AS base_price_inr
            FROM rooms r
            JOIN room_types rt ON r.room_type_id = rt.room_type_id
            WHERE r.branch_id = %s
              AND r.status != 'MAINTENANCE'
              AND r.room_id NOT IN (
                  SELECT b.room_id FROM bookings b
                  WHERE b.status IN ('CONFIRMED', 'CHECKED_IN')
                    AND b.check_in_date < %s AND b.check_out_date > %s
              )
            ORDER BY r.room_number ASC
            """,
            (branch_id, check_out, check_in),
        )
        return {"rooms": cur.fetchall()}


@router.patch("/staff/{staff_id}/terminate")
def terminate_staff_member(
    staff_id: int,
    user: AuthUser = Depends(require_roles(*HR_ROLES)),
):
    with db_transaction() as cur:
        cur.execute("SELECT branch_id, role, employment_status FROM staff WHERE staff_id = %s FOR UPDATE", (staff_id,))
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Staff member not found")
        _enforce_branch_scope(user, row["branch_id"])
        if user.role == "DEPT_HEAD" and row["role"] not in ("STAFF", "FRONT_DESK"):
            raise HTTPException(status_code=403, detail="Department Heads (HR) can only terminate FRONT_DESK or STAFF")
        if user.role == "BRANCH_MANAGER" and row["role"] in ("BRANCH_MANAGER", "CHAIN_ADMIN", "PLATFORM_ADMIN"):
            raise HTTPException(status_code=403, detail="Branch Managers cannot terminate managers or admins")
        if row["employment_status"] == "TERMINATED":
            raise HTTPException(status_code=400, detail="Staff member is already terminated")

        cur.execute(
            "UPDATE staff SET employment_status = 'TERMINATED', is_active = FALSE, terminated_at = CURRENT_TIMESTAMP WHERE staff_id = %s",
            (staff_id,),
        )
    return {"staff_id": staff_id, "employment_status": "TERMINATED"}


@router.get("/payroll")
def list_payroll_records(
    branch_id: int = Query(default=1),
    pay_month: str = Query(default="2026-12"),
    user: AuthUser = Depends(require_roles(*HR_ROLES)),
):
    _enforce_branch_scope(user, branch_id)
    with db_readonly() as cur:
        cur.execute(
            """
            SELECT pr.payroll_id, pr.staff_id, s.full_name, s.email, s.role, d.name AS dept_name,
                   pr.pay_month,
                   CAST(pr.base_salary_inr AS DOUBLE) AS base_salary_inr,
                   CAST(pr.bonus_inr AS DOUBLE) AS bonus_inr,
                   CAST(pr.deductions_inr AS DOUBLE) AS deductions_inr,
                   CAST(pr.net_pay_inr AS DOUBLE) AS net_pay_inr,
                   pr.status, pr.paid_at
            FROM payroll_records pr
            JOIN staff s ON pr.staff_id = s.staff_id
            JOIN departments d ON s.dept_id = d.dept_id
            WHERE pr.branch_id = %s AND pr.pay_month = %s
            ORDER BY pr.status ASC, s.full_name ASC
            """,
            (branch_id, pay_month),
        )
        records = cur.fetchall()
        total_payroll = round(sum(float(r["net_pay_inr"]) for r in records), 2)
    return {"records": records, "total_payroll_inr": total_payroll, "pay_month": pay_month}


class GeneratePayrollRequest(BaseModel):
    branch_id: int
    pay_month: str = Field(pattern=r"^\d{4}-\d{2}$")


@router.post("/payroll/generate")
def generate_monthly_payroll(
    req: GeneratePayrollRequest,
    user: AuthUser = Depends(require_roles(*HR_ROLES)),
):
    _enforce_branch_scope(user, req.branch_id)
    with db_transaction() as cur:
        cur.execute(
            """
            INSERT IGNORE INTO payroll_records
            (staff_id, branch_id, pay_month, base_salary_inr, bonus_inr, deductions_inr, net_pay_inr, status)
            SELECT staff_id, branch_id, %s, salary_inr, 0.00, ROUND(salary_inr * 0.02, 2),
                   ROUND(salary_inr * 0.98, 2), 'PENDING'
            FROM staff
            WHERE branch_id = %s AND employment_status = 'ACTIVE'
            """,
            (req.pay_month, req.branch_id),
        )
        created = cur.rowcount
    return {"branch_id": req.branch_id, "pay_month": req.pay_month, "generated_count": created}


@router.patch("/payroll/{payroll_id}/pay")
def mark_payroll_paid(
    payroll_id: int,
    user: AuthUser = Depends(require_roles(*HR_ROLES)),
):
    with db_transaction() as cur:
        cur.execute("SELECT branch_id, status FROM payroll_records WHERE payroll_id = %s FOR UPDATE", (payroll_id,))
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Payroll record not found")
        _enforce_branch_scope(user, row["branch_id"])
        if row["status"] == "PAID":
            raise HTTPException(status_code=400, detail="Payroll already paid")
        cur.execute(
            "UPDATE payroll_records SET status = 'PAID', paid_at = CURRENT_TIMESTAMP WHERE payroll_id = %s",
            (payroll_id,),
        )
    return {"payroll_id": payroll_id, "status": "PAID"}
