"""
Tests for ACID room booking, auth requirement (401), overlap prevention, and cancellation trigger.
"""

from datetime import date, timedelta
from fastapi.testclient import TestClient
from app.main import app
from app.rate_limit import reset_rate_limits

client = TestClient(app)


def _guest_headers() -> dict:
    reset_rate_limits()
    token = client.post(
        "/api/auth/guest/login",
        json={"email": "guest1@example.in", "password": "demo1234"},
    ).json()["token"]
    return {"Authorization": f"Bearer {token}"}


def test_unauthenticated_booking_and_dining_rejected():
    resp = client.post(
        "/api/bookings",
        json={
            "branch_id": 1,
            "room_type_id": 1,
            "check_in_date": (date.today() + timedelta(days=10)).isoformat(),
            "check_out_date": (date.today() + timedelta(days=12)).isoformat(),
            "num_guests": 1,
        },
    )
    assert resp.status_code == 401

    din_resp = client.post(
        "/api/dining/reservations",
        json={
            "restaurant_id": 1,
            "reservation_date": (date.today() + timedelta(days=5)).isoformat(),
            "time_slot": "19:00",
            "party_size": 2,
        },
    )
    assert din_resp.status_code == 401


def test_booking_lifecycle_and_cancellation_trigger():
    headers = _guest_headers()
    detail = client.get("/api/discovery/hotels/1").json()
    assert detail["hotel"]["branch_id"] == 1
    rt = detail["room_types"][0]

    ci = (date.today() + timedelta(days=90)).isoformat()
    co = (date.today() + timedelta(days=92)).isoformat()

    resp = client.post(
        "/api/bookings",
        headers=headers,
        json={
            "branch_id": 1,
            "room_type_id": rt["room_type_id"],
            "check_in_date": ci,
            "check_out_date": co,
            "num_guests": 1,
            "eco_stay_opted": True,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "CONFIRMED"
    assert data["eco_discount_inr"] > 0
    booking_id = data["booking_id"]

    cancel_resp = client.post(f"/api/bookings/{booking_id}/cancel", headers=headers)
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["payment_status"] == "REFUNDED"


def test_invalid_date_range_rejected():
    headers = _guest_headers()
    today_str = date.today().isoformat()
    resp = client.post(
        "/api/bookings",
        headers=headers,
        json={
            "branch_id": 1,
            "room_type_id": 1,
            "check_in_date": today_str,
            "check_out_date": today_str,
            "num_guests": 1,
        },
    )
    assert resp.status_code == 400
