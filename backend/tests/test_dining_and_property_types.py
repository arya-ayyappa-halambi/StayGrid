"""
Tests for 3 Property Types (STAY_ONLY, DINING_ONLY, STAY_AND_DINING),
District-style specific table reservation, double-booking prevention, and Host Desk lifecycle.
"""

import uuid
from datetime import date, timedelta
from fastapi.testclient import TestClient
from app.main import app
from app.rate_limit import reset_rate_limits

client = TestClient(app)


def test_three_property_types_filtering():
    reset_rate_limits()
    # Register a DINING_ONLY property
    mgr_email = f"diningonly.{uuid.uuid4().hex[:8]}@staygrid.in"
    reg = client.post(
        "/api/partners/register-hotel",
        json={
            "chain_id": 1,
            "hotel_name": "Saffron & Smoke Rooftop",
            "city": "Bengaluru",
            "state": "Karnataka",
            "address": "Church Street, Bengaluru",
            "latitude": 12.9752,
            "longitude": 77.6045,
            "star_rating": 5,
            "property_type": "DINING_ONLY",
            "eco_certified": True,
            "contact_phone": "+91-80-4111-9999",
            "restaurant": {
                "name": "Saffron & Smoke Rooftop",
                "cuisine_type": "Modern Grill",
                "avg_cost_for_two_inr": 2600,
                "total_capacity": 32,
            },
            "manager_name": "Kabir Rao",
            "manager_email": mgr_email,
            "manager_password": "Strong@123",
        },
    )
    assert reg.status_code == 200
    b_id = reg.json()["branch_id"]

    # DINING_ONLY must appear in /api/dining/restaurants and NOT in /api/discovery/hotels
    stays = client.get("/api/discovery/hotels").json()["hotels"]
    assert not any(h["branch_id"] == b_id for h in stays)
    assert any(h["branch_id"] == 6 for h in stays)  # STAY_ONLY branch 6

    rests = client.get("/api/dining/restaurants").json()["restaurants"]
    assert any(r["branch_id"] == b_id for r in rests)
    assert not any(r["branch_id"] == 6 for r in rests)


def test_specific_table_reservation_and_host_desk_lifecycle():
    reset_rate_limits()
    res_date = (date.today() + timedelta(days=15)).isoformat()
    slot = "20:00"
    detail = client.get(f"/api/dining/restaurants/1?reservation_date={res_date}&time_slot={slot}").json()
    avail_tables = [t for t in detail["tables"] if t["is_available"] and t["seating_capacity"] >= 2]
    assert len(avail_tables) > 0
    chosen = avail_tables[0]

    g_token = client.post(
        "/api/auth/guest/login",
        json={"email": "guest1@example.in", "password": "demo1234"},
    ).json()["token"]
    g_headers = {"Authorization": f"Bearer {g_token}"}

    # Book specific table as authenticated guest
    book_resp = client.post(
        "/api/dining/reservations",
        headers=g_headers,
        json={
            "restaurant_id": 1,
            "reservation_date": res_date,
            "time_slot": slot,
            "party_size": 2,
            "table_id": chosen["table_id"],
        },
    )
    assert book_resp.status_code == 200
    data = book_resp.json()
    assert data["reservation_code"].startswith("SG-DIN-")
    assert data["table_number"] == chosen["table_number"]

    # Double-booking same table & slot returns 409 Conflict
    dup_resp = client.post(
        "/api/dining/reservations",
        headers=g_headers,
        json={
            "restaurant_id": 1,
            "reservation_date": res_date,
            "time_slot": slot,
            "party_size": 2,
            "table_id": chosen["table_id"],
        },
    )
    assert dup_resp.status_code == 409

    # Host Desk: FRONT_DESK seats guest -> completes -> table becomes available again
    fd_token = client.post(
        "/api/auth/staff/login",
        json={"email": "frontdesk@staygrid.in", "password": "demo1234"},
    ).json()["token"]
    fd_headers = {"Authorization": f"Bearer {fd_token}"}

    hd = client.get(f"/api/dining/host-desk?branch_id=1&res_date={res_date}", headers=fd_headers)
    assert hd.status_code == 200
    assert any(r["reservation_id"] == data["reservation_id"] for r in hd.json()["reservations"])

    assert client.patch(
        f"/api/dining/reservations/{data['reservation_id']}/status",
        headers=fd_headers,
        json={"status": "SEATED"},
    ).status_code == 200

    assert client.patch(
        f"/api/dining/reservations/{data['reservation_id']}/status",
        headers=fd_headers,
        json={"status": "COMPLETED"},
    ).status_code == 200

    after_detail = client.get(f"/api/dining/restaurants/1?reservation_date={res_date}&time_slot={slot}").json()
    freed = next(t for t in after_detail["tables"] if t["table_id"] == chosen["table_id"])
    assert freed["is_available"] is True
