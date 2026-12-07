"""
Tests for Enterprise RBAC Separation of Duties, HR Hire/Terminate, Payroll, and Early Check-Out.
"""

import random
import uuid
from datetime import date, timedelta
from fastapi.testclient import TestClient
from app.main import app
from app.rate_limit import reset_rate_limits

client = TestClient(app)


def test_chain_admin_blocked_from_walk_in_and_front_desk_checkout_frees_room():
    reset_rate_limits()
    admin_token = client.post(
        "/api/auth/staff/login",
        json={"email": "admin@staygrid.in", "password": "demo1234"},
    ).json()["token"]

    offset = random.randint(250, 350)
    ci = date.today().isoformat()
    co = (date.today() + timedelta(days=2)).isoformat()

    # CHAIN_ADMIN gets 403 on walk-in booking
    admin_wi = client.post(
        "/api/bookings/walk-in",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "branch_id": 1,
            "room_type_id": 1,
            "check_in_date": ci,
            "check_out_date": co,
            "num_guests": 1,
            "guest_name": "Blocked Test",
            "guest_email": "blocked@example.in",
            "guest_phone": "+91-9876543210",
        },
    )
    assert admin_wi.status_code == 403

    # FRONT_DESK succeeds
    fd_token = client.post(
        "/api/auth/staff/login",
        json={"email": "frontdesk@staygrid.in", "password": "demo1234"},
    ).json()["token"]
    fd_headers = {"Authorization": f"Bearer {fd_token}"}

    # FRONT_DESK is blocked from payroll & hiring (403)
    assert client.get("/api/operations/payroll?branch_id=1", headers=fd_headers).status_code == 403

    future_ci = (date.today() + timedelta(days=offset)).isoformat()
    future_co = (date.today() + timedelta(days=offset + 2)).isoformat()

    avail_before = len(
        client.get(
            f"/api/operations/rooms/available?branch_id=1&check_in={future_ci}&check_out={future_co}",
            headers=fd_headers,
        ).json()["rooms"]
    )

    wi_resp = client.post(
        "/api/bookings/walk-in",
        headers=fd_headers,
        json={
            "branch_id": 1,
            "room_type_id": 1,
            "check_in_date": future_ci,
            "check_out_date": future_co,
            "num_guests": 1,
            "guest_name": "FrontDesk Guest",
            "guest_email": f"fd.{uuid.uuid4().hex[:6]}@example.in",
            "guest_phone": "+91-9876543210",
            "payment_method": "CASH",
            "check_in_now": True,
        },
    )
    assert wi_resp.status_code == 200
    booking_id = wi_resp.json()["booking_id"]

    avail_mid = len(
        client.get(
            f"/api/operations/rooms/available?branch_id=1&check_in={future_ci}&check_out={future_co}",
            headers=fd_headers,
        ).json()["rooms"]
    )
    assert avail_mid == avail_before - 1

    # Check-out frees room
    co_resp = client.post(f"/api/operations/bookings/{booking_id}/check-out", headers=fd_headers)
    assert co_resp.status_code == 200

    avail_after = len(
        client.get(
            f"/api/operations/rooms/available?branch_id=1&check_in={future_ci}&check_out={future_co}",
            headers=fd_headers,
        ).json()["rooms"]
    )
    assert avail_after == avail_before


def test_branch_manager_hire_payroll_and_terminate_blocks_login():
    reset_rate_limits()
    mgr_token = client.post(
        "/api/auth/staff/login",
        json={"email": "manager@staygrid.in", "password": "demo1234"},
    ).json()["token"]
    mgr_headers = {"Authorization": f"Bearer {mgr_token}"}

    # Branch Manager cannot access Branch 2 (403)
    assert client.get("/api/operations/departments?branch_id=2", headers=mgr_headers).status_code == 403

    new_email = f"newhire.{uuid.uuid4().hex[:8]}@staygrid.in"
    hire_resp = client.post(
        "/api/operations/staff",
        headers=mgr_headers,
        json={
            "branch_id": 1,
            "dept_id": 1,
            "full_name": "Priya Kulkarni",
            "email": new_email,
            "password": "Strong@123",
            "role": "FRONT_DESK",
            "salary_inr": 35000,
        },
    )
    assert hire_resp.status_code == 200
    staff_id = hire_resp.json()["staff_id"]

    # Generate payroll & mark paid
    gen_resp = client.post(
        "/api/operations/payroll/generate",
        headers=mgr_headers,
        json={"branch_id": 1, "pay_month": "2027-01"},
    )
    assert gen_resp.status_code == 200

    pay_list = client.get("/api/operations/payroll?branch_id=1&pay_month=2027-01", headers=mgr_headers).json()["records"]
    rec = next(r for r in pay_list if r["staff_id"] == staff_id)
    assert rec["status"] == "PENDING"

    pay_resp = client.patch(f"/api/operations/payroll/{rec['payroll_id']}/pay", headers=mgr_headers)
    assert pay_resp.status_code == 200
    assert pay_resp.json()["status"] == "PAID"

    # Terminate staff -> subsequent login returns 403
    term_resp = client.patch(f"/api/operations/staff/{staff_id}/terminate", headers=mgr_headers)
    assert term_resp.status_code == 200
    assert term_resp.json()["employment_status"] == "TERMINATED"

    reset_rate_limits()
    login_after_term = client.post(
        "/api/auth/staff/login",
        json={"email": new_email, "password": "Strong@123"},
    )
    assert login_after_term.status_code == 403
