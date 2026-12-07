"""
Tests for ACID room booking, overlap prevention, and cancellation trigger.
"""

from datetime import date, timedelta
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_booking_lifecycle_and_cancellation_trigger():
    # Find a branch & room type
    detail = client.get("/api/discovery/hotels/1").json()
    assert detail["hotel"]["branch_id"] == 1
    rt = detail["room_types"][0]

    ci = (date.today() + timedelta(days=90)).isoformat()
    co = (date.today() + timedelta(days=92)).isoformat()

    resp = client.post(
        "/api/bookings",
        json={
            "branch_id": 1,
            "room_type_id": rt["room_type_id"],
            "check_in_date": ci,
            "check_out_date": co,
            "num_guests": 1,
            "eco_stay_opted": True,
            "guest_id": 1,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "CONFIRMED"
    assert data["eco_discount_inr"] > 0
    booking_id = data["booking_id"]

    # Cancel booking -> should trigger invoice REFUNDED
    cancel_resp = client.post(f"/api/bookings/{booking_id}/cancel")
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["payment_status"] == "REFUNDED"


def test_invalid_date_range_rejected():
    today_str = date.today().isoformat()
    resp = client.post(
        "/api/bookings",
        json={
            "branch_id": 1,
            "room_type_id": 1,
            "check_in_date": today_str,
            "check_out_date": today_str,
            "num_guests": 1,
        },
    )
    assert resp.status_code == 400
