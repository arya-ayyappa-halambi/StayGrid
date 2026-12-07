"""
Tests for Rubric SQL insights, sustainability metrics, and ML 90-day forecast (Role-Gated).
"""

from fastapi.testclient import TestClient
from app.main import app
from app.rate_limit import reset_rate_limits

client = TestClient(app)


def _admin_headers() -> dict:
    reset_rate_limits()
    token = client.post(
        "/api/auth/staff/login",
        json={"email": "platform@staygrid.in", "password": "demo1234"},
    ).json()["token"]
    return {"Authorization": f"Bearer {token}"}


def test_analytics_requires_manager_or_admin():
    # Guest/unauthenticated gets 403
    assert client.get("/api/analytics/rubric-insights").status_code == 403


def test_rubric_insights_endpoint():
    resp = client.get("/api/analytics/rubric-insights", headers=_admin_headers())
    assert resp.status_code == 200
    insights = resp.json()["insights"]
    assert len(insights) == 5
    for card in insights:
        assert "sql" in card and len(card["sql"]) > 20
        assert len(card["rows"]) > 0


def test_sustainability_endpoint():
    resp = client.get("/api/analytics/sustainability", headers=_admin_headers())
    assert resp.status_code == 200
    data = resp.json()
    assert data["totals"]["water_saved_liters"] > 0
    assert data["totals"]["energy_saved_kwh"] > 0
    assert len(data["branches"]) >= 8


def test_ml_forecast_endpoint():
    resp = client.get("/api/analytics/forecast?branch_id=1", headers=_admin_headers())
    assert resp.status_code == 200
    data = resp.json()
    assert len(data["forecast"]) == 90
    assert data["summary"]["avg_predicted_occupancy"] > 0
