"""
Tests for Commercial Production Upgrade:
- Strict 422 validation (email, phone, strong password)
- 429 Rate limiting on login
- PAY_AT_HOTEL 20% advance -> PARTIALLY_PAID -> ERP /settle -> PAID
- Room availability decrementing immediately after booking
"""

from datetime import date, timedelta
from fastapi.testclient import TestClient
from app.main import app
from app.rate_limit import reset_rate_limits

client = TestClient(app)


def test_strict_validation_returns_422():
    reset_rate_limits()
    resp = client.post(
        "/api/auth/guest/signup",
        json={
            "full_name": "Test User",
            "email": "not-an-email",
            "phone": "12345",
            "password": "weak",
        },
    )
    assert resp.status_code == 422


def test_rate_limiter_returns_429_on_login_burst():
    reset_rate_limits()
    for _ in range(5):
        client.post(
            "/api/auth/guest/login",
            json={"email": "guest1@example.in", "password": "wrongpassword"},
        )
    burst = client.post(
        "/api/auth/guest/login",
        json={"email": "guest1@example.in", "password": "wrongpassword"},
    )
    assert burst.status_code == 429
    assert "Retry-After" in burst.headers
    reset_rate_limits()


def test_pay_at_hotel_advance_and_erp_settle_and_availability_decrement():
    import random
    reset_rate_limits()
    g_token = client.post(
        "/api/auth/guest/login",
        json={"email": "guest1@example.in", "password": "demo1234"},
    ).json()["token"]
    g_headers = {"Authorization": f"Bearer {g_token}"}

    offset = random.randint(400, 600)
    ci = (date.today() + timedelta(days=offset)).isoformat()
    co = (date.today() + timedelta(days=offset + 2)).isoformat()

    before_detail = client.get(f"/api/discovery/hotels/1?check_in={ci}&check_out={co}").json()
    rt = before_detail["room_types"][0]
    avail_before = rt["available_rooms"]
    assert avail_before > 0

    bk_resp = client.post(
        "/api/bookings",
        headers=g_headers,
        json={
            "branch_id": 1,
            "room_type_id": rt["room_type_id"],
            "check_in_date": ci,
            "check_out_date": co,
            "num_guests": 1,
            "payment_method": "PAY_AT_HOTEL",
            "advance_method": "UPI",
            "pay_at_hotel": True,
        },
    )
    assert bk_resp.status_code == 200
    bk = bk_resp.json()
    assert bk["payment_status"] == "PARTIALLY_PAID"
    assert bk["advance_paid_inr"] > 0
    assert bk["balance_due_inr"] > 0

    # Verify availability decremented immediately
    after_detail = client.get(f"/api/discovery/hotels/1?check_in={ci}&check_out={co}").json()
    avail_after = next(
        r["available_rooms"] for r in after_detail["room_types"] if r["room_type_id"] == rt["room_type_id"]
    )
    assert avail_after == avail_before - 1

    # Staff login & settle remaining 80% balance
    staff_login = client.post(
        "/api/auth/staff/login",
        json={"email": "management.1@staygrid.in", "password": "demo1234"},
    )
    token = staff_login.json()["token"]
    settle_resp = client.post(
        f"/api/operations/invoices/{bk['invoice_id']}/settle",
        headers={"Authorization": f"Bearer {token}"},
        json={"payment_method": "CASH"},
    )
    assert settle_resp.status_code == 200
    assert settle_resp.json()["payment_status"] == "PAID"
