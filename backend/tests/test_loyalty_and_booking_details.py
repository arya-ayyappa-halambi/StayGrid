"""
Tests for Customer Loyalty Badges/Discounts, Booking Reference Code (SG-YYYY-XXXXXX), and Booking Lookup.
"""

import random
from datetime import date, timedelta
from fastapi.testclient import TestClient
from app.main import app
from app.rate_limit import reset_rate_limits

client = TestClient(app)


def test_loyalty_discount_booking_code_and_lookup():
    reset_rate_limits()
    # Set guest 1 to PLATINUM via PLATFORM_ADMIN
    p_token = client.post(
        "/api/auth/staff/login",
        json={"email": "platform@staygrid.in", "password": "demo1234"},
    ).json()["token"]
    assert client.patch(
        "/api/platform/guests/1/tier",
        headers={"Authorization": f"Bearer {p_token}"},
        json={"loyalty_tier": "PLATINUM"},
    ).status_code == 200

    offset = random.randint(280, 390)
    ci = (date.today() + timedelta(days=offset)).isoformat()
    co = (date.today() + timedelta(days=offset + 2)).isoformat()

    g_token = client.post(
        "/api/auth/guest/login",
        json={"email": "guest1@example.in", "password": "demo1234"},
    ).json()["token"]

    bk_resp = client.post(
        "/api/bookings",
        headers={"Authorization": f"Bearer {g_token}"},
        json={
            "branch_id": 1,
            "room_type_id": 1,
            "check_in_date": ci,
            "check_out_date": co,
            "num_guests": 1,
            "eco_stay_opted": False,
        },
    )
    assert bk_resp.status_code == 200
    bk = bk_resp.json()
    assert bk["booking_code"].startswith("SG-")
    assert bk["loyalty_tier"] == "PLATINUM"
    assert bk["loyalty_discount_inr"] > 0
    assert bk["hotel_name"]
    assert bk["hotel_address"]

    lookup = client.get(f"/api/bookings/lookup?code={bk['booking_code']}")
    assert lookup.status_code == 200
    rows = lookup.json()["bookings"]
    assert len(rows) == 1
    assert rows[0]["booking_id"] == bk["booking_id"]
    assert rows[0]["loyalty_discount_inr"] == bk["loyalty_discount_inr"]

    # Recommendations: 401 when logged out, personalized when logged in
    assert client.get("/api/discovery/recommendations").status_code == 401
    rec_resp = client.get("/api/discovery/recommendations", headers={"Authorization": f"Bearer {g_token}"})
    assert rec_resp.status_code == 200
    recs = rec_resp.json()["recommendations"]
    assert len(recs) == 4
    assert all("recommendation_reason" in r for r in recs)
