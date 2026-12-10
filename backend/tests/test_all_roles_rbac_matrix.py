"""
Comprehensive end-to-end verification of all 7 StayGrid profiles (GUEST + 6-tier Staff RBAC):
ensures every seeded demo profile logs in cleanly, accesses its permitted workflows,
and is strictly blocked (403) from unauthorized roles/branches/chains.
"""

from fastapi.testclient import TestClient
from app.main import app
from app.rate_limit import reset_rate_limits

client = TestClient(app)


def _login_staff(email: str) -> tuple[str, dict]:
    reset_rate_limits()
    resp = client.post("/api/auth/staff/login", json={"email": email, "password": "demo1234"})
    assert resp.status_code == 200, f"Login failed for {email}: {resp.text}"
    data = resp.json()
    return data["token"], data["user"]


def test_all_seven_profiles_login_and_rbac_matrix():
    reset_rate_limits()

    # 1. GUEST
    g_resp = client.post("/api/auth/guest/login", json={"email": "guest1@example.in", "password": "demo1234"})
    assert g_resp.status_code == 200
    g_tok = g_resp.json()["token"]
    assert g_resp.json()["user"]["role"] == "GUEST"
    g_hdr = {"Authorization": f"Bearer {g_tok}"}
    assert client.get("/api/discovery/recommendations", headers=g_hdr).status_code == 200
    assert client.get("/api/bookings/my-analytics", headers=g_hdr).status_code == 200
    assert client.get("/api/operations/tasks?branch_id=1", headers=g_hdr).status_code == 403
    assert client.get("/api/analytics/rubric-insights", headers=g_hdr).status_code == 403

    # 2. PLATFORM_ADMIN
    p_tok, p_user = _login_staff("platform@staygrid.in")
    assert p_user["role"] == "PLATFORM_ADMIN"
    p_hdr = {"Authorization": f"Bearer {p_tok}"}
    assert client.get("/api/platform/overview", headers=p_hdr).status_code == 200
    assert client.get("/api/analytics/rubric-insights", headers=p_hdr).status_code == 200
    assert client.get("/api/analytics/forecast", headers=p_hdr).status_code == 200

    # 3. CHAIN_ADMIN (Chain #1)
    c_tok, c_user = _login_staff("admin@staygrid.in")
    assert c_user["role"] == "CHAIN_ADMIN"
    c_hdr = {"Authorization": f"Bearer {c_tok}"}
    assert client.get("/api/analytics/rubric-insights", headers=c_hdr).status_code == 200
    assert client.get("/api/operations/room-types?branch_id=1", headers=c_hdr).status_code == 200
    assert client.get("/api/platform/overview", headers=c_hdr).status_code == 403
    assert client.get("/api/operations/departments?branch_id=2", headers=c_hdr).status_code == 403  # Chain 2 branch

    # 4. BRANCH_MANAGER (Branch #1)
    m_tok, m_user = _login_staff("manager@staygrid.in")
    assert m_user["role"] == "BRANCH_MANAGER"
    m_hdr = {"Authorization": f"Bearer {m_tok}"}
    assert client.get("/api/analytics/rubric-insights?branch_id=1", headers=m_hdr).status_code == 200
    assert client.get("/api/operations/room-types?branch_id=1", headers=m_hdr).status_code == 200
    assert client.get("/api/operations/payroll?branch_id=1&pay_month=2026-12", headers=m_hdr).status_code == 200
    assert client.get("/api/operations/room-types?branch_id=3", headers=m_hdr).status_code == 403
    assert client.get("/api/platform/overview", headers=m_hdr).status_code == 403

    # 5. DEPT_HEAD (HR, Branch #1)
    d_tok, d_user = _login_staff("depthead@staygrid.in")
    assert d_user["role"] == "DEPT_HEAD"
    d_hdr = {"Authorization": f"Bearer {d_tok}"}
    assert client.get("/api/operations/departments?branch_id=1", headers=d_hdr).status_code == 200
    assert client.get("/api/operations/payroll?branch_id=1&pay_month=2026-12", headers=d_hdr).status_code == 200
    assert client.get("/api/analytics/rubric-insights?branch_id=1", headers=d_hdr).status_code == 403
    assert client.get("/api/operations/room-types?branch_id=1", headers=d_hdr).status_code == 403

    # 6. FRONT_DESK (Branch #1)
    f_tok, f_user = _login_staff("frontdesk@staygrid.in")
    assert f_user["role"] == "FRONT_DESK"
    f_hdr = {"Authorization": f"Bearer {f_tok}"}
    assert client.get("/api/operations/timeline?branch_id=1", headers=f_hdr).status_code == 200
    assert client.get("/api/operations/ledger?branch_id=1", headers=f_hdr).status_code == 200
    assert client.get("/api/operations/payroll?branch_id=1&pay_month=2026-12", headers=f_hdr).status_code == 403
    assert client.get("/api/analytics/rubric-insights?branch_id=1", headers=f_hdr).status_code == 403

    # 7. STAFF (Branch #1)
    s_tok, s_user = _login_staff("staff@staygrid.in")
    assert s_user["role"] == "STAFF"
    s_hdr = {"Authorization": f"Bearer {s_tok}"}
    assert client.get("/api/operations/tasks?branch_id=1", headers=s_hdr).status_code == 200
    assert client.get("/api/operations/ledger?branch_id=1", headers=s_hdr).status_code == 403
    assert client.get("/api/operations/payroll?branch_id=1&pay_month=2026-12", headers=s_hdr).status_code == 403
    assert client.get("/api/analytics/rubric-insights?branch_id=1", headers=s_hdr).status_code == 403
