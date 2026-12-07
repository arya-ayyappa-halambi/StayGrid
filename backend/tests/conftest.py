import pytest
from app.database import db_readonly, db_transaction


@pytest.fixture(scope="session", autouse=True)
def cleanup_test_branches():
    with db_readonly() as cur:
        cur.execute("SELECT COALESCE(MAX(branch_id), 0) AS max_id FROM hotel_branches")
        row = cur.fetchone()
        baseline_max_id = int(row["max_id"]) if row else 0

    yield

    with db_transaction() as cur:
        cur.execute(
            "DELETE tr FROM table_reservations tr JOIN restaurants r ON tr.restaurant_id = r.restaurant_id WHERE r.branch_id > %s",
            (baseline_max_id,),
        )
        cur.execute(
            "DELETE rt FROM restaurant_tables rt JOIN restaurants r ON rt.restaurant_id = r.restaurant_id WHERE r.branch_id > %s",
            (baseline_max_id,),
        )
        cur.execute("DELETE FROM restaurants WHERE branch_id > %s", (baseline_max_id,))
        cur.execute("DELETE FROM service_tasks WHERE branch_id > %s", (baseline_max_id,))
        cur.execute("DELETE FROM payroll_records WHERE branch_id > %s", (baseline_max_id,))
        cur.execute("DELETE FROM staff WHERE branch_id > %s", (baseline_max_id,))
        cur.execute("DELETE FROM departments WHERE branch_id > %s", (baseline_max_id,))
        cur.execute("DELETE FROM bookings WHERE branch_id > %s", (baseline_max_id,))
        cur.execute("DELETE FROM rooms WHERE branch_id > %s", (baseline_max_id,))
        cur.execute("DELETE FROM room_types WHERE branch_id > %s", (baseline_max_id,))
        cur.execute("DELETE FROM hotel_branches WHERE branch_id > %s", (baseline_max_id,))
