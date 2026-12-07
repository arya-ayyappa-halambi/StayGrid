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


def test_guest_analytics_and_chain_scoped_analytics():
    reset_rate_limits()
    # Guest personal analytics: 401 when logged out, live SQL fields when logged in
    assert client.get("/api/bookings/my-analytics").status_code == 401
    g_login = client.post(
        "/api/auth/guest/login",
        json={"email": "guest1@example.in", "password": "demo1234"},
    )
    assert g_login.status_code == 200
    g_token = g_login.json()["token"]

    ga_resp = client.get(
        "/api/bookings/my-analytics",
        headers={"Authorization": f"Bearer {g_token}"},
    )
    assert ga_resp.status_code == 200
    ga = ga_resp.json()
    for key in (
        "total_stays",
        "total_nights",
        "total_dining",
        "total_spend_inr",
        "total_savings_inr",
        "water_saved_liters",
        "energy_saved_kwh",
        "loyalty_tier",
        "next_tier",
        "progress_pct",
        "amount_to_next_tier_inr",
        "city_breakdown",
    ):
        assert key in ga

    # Chain admin scoped analytics & staff roster (excluding PLATFORM_ADMIN)
    c_login = client.post(
        "/api/auth/staff/login",
        json={"email": "admin@staygrid.in", "password": "demo1234"},
    )
    assert c_login.status_code == 200
    c_token = c_login.json()["token"]
    c_headers = {"Authorization": f"Bearer {c_token}"}

    rubric_resp = client.get("/api/analytics/rubric-insights", headers=c_headers)
    assert rubric_resp.status_code == 200
    assert "insights" in rubric_resp.json()
    assert len(rubric_resp.json()["insights"]) > 0

    staff_resp = client.get("/api/operations/departments?branch_id=1", headers=c_headers)
    assert staff_resp.status_code == 200
    roles = {s["role"] for s in staff_resp.json()["staff"]}
    assert "PLATFORM_ADMIN" not in roles
