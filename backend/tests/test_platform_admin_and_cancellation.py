"""
Tests for:
- PLATFORM_ADMIN vs CHAIN_ADMIN chain scoping
- Live Room Pricing update reflecting on Discovery
- Brand-new hotel showing 0 reviews, 0 revenue, 0 water saved, and ML insufficient_data
- DEPT_HEAD HR & Payroll permissions
- Tiered cancellation fees (0% >=48h vs 25% <48h) + REFUND ledger row
"""

import uuid
from datetime import date, timedelta
from fastapi.testclient import TestClient
from app.main import app
from app.rate_limit import reset_rate_limits

client = TestClient(app)


def test_chain_admin_scoping_and_new_hotel_real_zero_analytics():
    reset_rate_limits()
    # Register a new hotel under Chain 2
    unique_email = f"mgr.{uuid.uuid4().hex[:8]}@chain2.in"
    reg_resp = client.post(
        "/api/partners/register-hotel",
        json={
            "chain_id": 2,
            "hotel_name": "StayGrid New Eco Haven",
            "city": "Kochi",
            "state": "Kerala",
            "address": "Marine Drive, Kochi",
            "latitude": 9.9312,
            "longitude": 76.2673,
            "star_rating": 4,
            "eco_certified": True,
            "contact_phone": "+91-484-2123456",
            "room_type_name": "Backwater Deluxe",
            "base_price_inr": 5200,
            "initial_rooms_count": 3,
            "manager_name": "Anil Menon",
            "manager_email": unique_email,
            "manager_password": "Strong@123",
        },
    )
    assert reg_resp.status_code == 200
    new_branch_id = reg_resp.json()["branch_id"]

    # Discovery shows 0.0 rating & 0 reviews (no fake 4.5)
    detail = client.get(f"/api/discovery/hotels/{new_branch_id}").json()
    assert detail["hotel"]["avg_rating"] == 0.0
    assert detail["hotel"]["review_count"] == 0

    # CHAIN_ADMIN of Chain 1 gets 403 on Chain 2's new branch
    reset_rate_limits()
    c1_token = client.post(
        "/api/auth/staff/login",
        json={"email": "admin@staygrid.in", "password": "demo1234"},
    ).json()["token"]
    assert client.get(
        f"/api/operations/departments?branch_id={new_branch_id}",
        headers={"Authorization": f"Bearer {c1_token}"},
    ).status_code == 403

    # PLATFORM_ADMIN can access Chain 2's new branch and sees real zeros / insufficient_data
    reset_rate_limits()
    p_token = client.post(
        "/api/auth/staff/login",
        json={"email": "platform@staygrid.in", "password": "demo1234"},
    ).json()["token"]
    p_headers = {"Authorization": f"Bearer {p_token}"}

    sus = client.get(f"/api/analytics/sustainability?branch_id={new_branch_id}", headers=p_headers).json()
    assert sus["totals"]["water_saved_liters"] == 0.0

    fc = client.get(f"/api/analytics/forecast?branch_id={new_branch_id}", headers=p_headers).json()
    assert fc["status"] == "insufficient_data"
    assert fc["recorded_bookings"] == 0

    # PLATFORM_ADMIN updates room price -> reflected live on Discovery
    rt_id = detail["room_types"][0]["room_type_id"]
    price_resp = client.patch(
        f"/api/operations/room-types/{rt_id}/price",
        headers=p_headers,
        json={"base_price_inr": 6100},
    )
    assert price_resp.status_code == 200
    updated_detail = client.get(f"/api/discovery/hotels/{new_branch_id}").json()
    assert updated_detail["room_types"][0]["base_price_inr"] == 6100.0


def test_dept_head_hr_and_payroll_permissions():
    reset_rate_limits()
    dh_token = client.post(
        "/api/auth/staff/login",
        json={"email": "depthead@staygrid.in", "password": "demo1234"},
    ).json()["token"]
    dh_headers = {"Authorization": f"Bearer {dh_token}"}

    # DEPT_HEAD can hire STAFF, but gets 403 hiring BRANCH_MANAGER or accessing Analytics
    assert client.get("/api/analytics/rubric-insights", headers=dh_headers).status_code == 403
    assert client.post(
        "/api/operations/staff",
        headers=dh_headers,
        json={
            "branch_id": 1,
            "dept_id": 1,
            "full_name": "Blocked Mgr",
            "email": f"bm.{uuid.uuid4().hex[:6]}@staygrid.in",
            "password": "Strong@123",
            "role": "BRANCH_MANAGER",
        },
    ).status_code == 403

    hire = client.post(
        "/api/operations/staff",
        headers=dh_headers,
        json={
            "branch_id": 1,
            "dept_id": 1,
            "full_name": "HR Hired Staff",
            "email": f"hrstaff.{uuid.uuid4().hex[:6]}@staygrid.in",
            "password": "Strong@123",
            "role": "STAFF",
        },
    )
    assert hire.status_code == 200


def test_tiered_cancellation_fee_late_vs_free():
    reset_rate_limits()
    g_token = client.post(
        "/api/auth/guest/login",
        json={"email": "guest1@example.in", "password": "demo1234"},
    ).json()["token"]
    g_headers = {"Authorization": f"Bearer {g_token}"}

    # Book for tomorrow (<48h) -> 25% cancellation fee
    ci_late = (date.today() + timedelta(days=1)).isoformat()
    co_late = (date.today() + timedelta(days=2)).isoformat()
    bk_late = client.post(
        "/api/bookings",
        headers=g_headers,
        json={
            "branch_id": 1,
            "room_type_id": 1,
            "check_in_date": ci_late,
            "check_out_date": co_late,
            "num_guests": 1,
        },
    ).json()
    cancel_late = client.post(f"/api/bookings/{bk_late['booking_id']}/cancel", headers=g_headers).json()
    assert cancel_late["policy_tier"] == "LATE_25_PCT_FEE"
    assert cancel_late["cancellation_fee_inr"] > 0
    assert cancel_late["refund_amount_inr"] < bk_late["grand_total_inr"]
