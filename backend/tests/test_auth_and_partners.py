"""
Tests for Dual-Portal Auth (Guest Signup/Login, Staff Login) and Partner Hotel Registration.
"""

import uuid
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_guest_signup_and_login():
    unique_email = f"traveler.{uuid.uuid4().hex[:8]}@example.in"
    signup_resp = client.post(
        "/api/auth/guest/signup",
        json={
            "full_name": "Ananya Verma",
            "email": unique_email,
            "phone": "+91-9876543210",
            "password": "Secret@123",
        },
    )
    assert signup_resp.status_code == 200
    assert signup_resp.json()["user"]["role"] == "GUEST"
    assert signup_resp.json()["token"]

    login_resp = client.post(
        "/api/auth/guest/login",
        json={"email": unique_email, "password": "Secret@123"},
    )
    assert login_resp.status_code == 200
    assert login_resp.json()["user"]["email"] == unique_email


def test_staff_login_seeded_account():
    resp = client.post(
        "/api/auth/staff/login",
        json={"email": "management.1@staygrid.in", "password": "demo1234"},
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["user"]["role"] == "CHAIN_ADMIN"
    assert data["token"]


def test_partner_register_hotel_atomic():
    unique_email = f"mgr.{uuid.uuid4().hex[:8]}@partnerhotel.in"
    resp = client.post(
        "/api/partners/register-hotel",
        json={
            "chain_id": 1,
            "hotel_name": "StayGrid Koregaon Park",
            "city": "Pune",
            "state": "Maharashtra",
            "address": "Lane 7, Koregaon Park",
            "latitude": 18.5362,
            "longitude": 73.8939,
            "star_rating": 5,
            "eco_certified": True,
            "contact_phone": "+91-20-6123-9999",
            "room_type_name": "Garden Suite",
            "base_price_inr": 6800,
            "initial_rooms_count": 4,
            "manager_name": "Rohan Kulkarni",
            "manager_email": unique_email,
            "manager_password": "mgrpass123",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["branch_id"] > 0
    assert data["user"]["role"] == "BRANCH_MANAGER"

    # Verify new hotel is immediately searchable in Discovery
    disc_resp = client.get("/api/discovery/hotels?city=Pune")
    assert disc_resp.status_code == 200
    assert any(h["branch_id"] == data["branch_id"] for h in disc_resp.json()["hotels"])
