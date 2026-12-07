"""
Tests for Platform Super Admin HQ Governance (/api/platform/*).
"""

from fastapi.testclient import TestClient
from app.main import app
from app.rate_limit import reset_rate_limits

client = TestClient(app)


def test_platform_hq_rbac_branch_suspend_and_guest_tier():
    reset_rate_limits()
    chain_token = client.post(
        "/api/auth/staff/login",
        json={"email": "admin@staygrid.in", "password": "demo1234"},
    ).json()["token"]
    # CHAIN_ADMIN gets 403 on /api/platform/overview
    assert client.get(
        "/api/platform/overview",
        headers={"Authorization": f"Bearer {chain_token}"},
    ).status_code == 403

    reset_rate_limits()
    plat_token = client.post(
        "/api/auth/staff/login",
        json={"email": "platform@staygrid.in", "password": "demo1234"},
    ).json()["token"]
    headers = {"Authorization": f"Bearer {plat_token}"}

    ov = client.get("/api/platform/overview", headers=headers)
    assert ov.status_code == 200
    assert ov.json()["financials"]["platform_commission_inr"] > 0

    # Suspend branch 2 -> hidden from discovery -> reactivate
    assert client.patch("/api/platform/branches/2/status", headers=headers, json={"is_active": False}).status_code == 200
    hotels_suspended = client.get("/api/discovery/hotels").json()["hotels"]
    assert not any(h["branch_id"] == 2 for h in hotels_suspended)

    assert client.patch("/api/platform/branches/2/status", headers=headers, json={"is_active": True}).status_code == 200
    hotels_active = client.get("/api/discovery/hotels").json()["hotels"]
    assert any(h["branch_id"] == 2 for h in hotels_active)

    # Update guest tier
    assert client.patch("/api/platform/guests/1/tier", headers=headers, json={"loyalty_tier": "PLATINUM"}).status_code == 200
