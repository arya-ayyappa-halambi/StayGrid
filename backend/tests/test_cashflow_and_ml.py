"""
Tests for Walk-In Booking + Cash Flow Ledger, and ML Apply-Pricing updating live room rates.
"""

from datetime import date, timedelta
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_walk_in_booking_and_cash_ledger():
    # Login as staff
    login_resp = client.post(
        "/api/auth/staff/login",
        json={"email": "frontdesk@staygrid.in", "password": "demo1234"},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    import random
    offset = random.randint(200, 400)
    ci = (date.today() + timedelta(days=offset)).isoformat()
    co = (date.today() + timedelta(days=offset + 2)).isoformat()

    wi_resp = client.post(
        "/api/bookings/walk-in",
        headers=headers,
        json={
            "branch_id": 1,
            "room_type_id": 1,
            "check_in_date": ci,
            "check_out_date": co,
            "num_guests": 2,
            "guest_name": "WalkIn Guest",
            "guest_email": "walkinguest.test@example.in",
            "guest_phone": "+91-9988776655",
            "booking_channel": "WALK_IN",
            "payment_method": "CASH",
            "check_in_now": False,
        },
    )
    assert wi_resp.status_code == 200
    assert wi_resp.json()["payment_method"] == "CASH"

    ledger_resp = client.get("/api/operations/ledger?branch_id=1&payment_method=CASH", headers=headers)
    assert ledger_resp.status_code == 200
    assert ledger_resp.json()["summary"]["cash_collected_inr"] > 0
    assert len(ledger_resp.json()["transactions"]) > 0


def test_ml_apply_pricing_updates_live_rates():
    from app.rate_limit import reset_rate_limits
    reset_rate_limits()
    token = client.post(
        "/api/auth/staff/login",
        json={"email": "platform@staygrid.in", "password": "demo1234"},
    ).json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    before = client.get("/api/discovery/hotels/1").json()["room_types"][0]["base_price_inr"]
    apply_resp = client.patch("/api/analytics/apply-pricing", headers=headers, json={"branch_id": 1, "multiplier": 1.10})
    assert apply_resp.status_code == 200
    after = client.get("/api/discovery/hotels/1").json()["room_types"][0]["base_price_inr"]
    assert after != before
    # Revert back
    client.patch("/api/analytics/apply-pricing", headers=headers, json={"branch_id": 1, "multiplier": 1.0 / 1.10})
