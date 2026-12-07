# StayGrid — Multi-Branch Hotel & Dining Management System

**Course:** Database Management Systems (`26CS3IPDBM`) — Micro Project (AAT)  
**Repository:** https://github.com/arya-ayyappa-halambi/StayGrid  
**Tech Stack:** MySQL 8.0 (Raw Parameterized `PyMySQL`, Triggers, Views, ACID Transactions) • FastAPI • Scikit-Learn (`RandomForestRegressor`) • React 18 + TypeScript + Tailwind CSS • Leaflet + OpenStreetMap + Nominatim

---

## 1. Problem Definition & Requirements Analysis *(Rubric: 2 Marks)*

### Problem Statement
Hospitality chains operating multiple hotel branches and in-house restaurants struggle with fragmented systems: guest-facing booking portals are disconnected from internal Front Desk timelines, housekeeping turn-over queues, HR/payroll, and cash registers. This leads to double-bookings, stale room availability, untracked walk-in cash settlements, and blind pricing decisions.

### Scope & Objectives
StayGrid unifies **External Guest Discovery, Booking & Dining** with **Internal 6-Tier Hotel ERP Operations** on a single **16-table 3NF MySQL 8.0** database:
- **Customer Portal (`/`):** Hyperlocal GPS, text, & city-based hotel/restaurant discovery across 3 property types (`STAY_ONLY`, `DINING_ONLY`, `STAY_AND_DINING`), real-time room & table availability, login-gated booking & payment simulation (`UPI`, `CARD`, `PAY_AT_HOTEL` 20% advance + 80% balance due), Eco-Stay 8% discount, SQL-backed personalized **"Recommended For You"**, **Personal Travel & Loyalty Analytics** (`/trips`), tiered cancellation fees/refunds, and verified reviews.
- **Partner & Employee ERP Portal (`/erp`, `/partner/register`):** Atomic multi-branch hotel onboarding, role-scoped **Analytics & ML Forecasts** landing tab, Front Desk Gantt room timeline with trigger-driven Check-In/Out, Restaurant Host Desk (`CONFIRMED → SEATED → COMPLETED`), Walk-In/Phone bookings, Cash/UPI/Card ledger & balance settlement, dedicated **Staff Roster** (Hire/Soft-Terminate), 3NF Payroll, **Room Pricing & Inventory** (create room categories & add rooms), and **Platform Super Admin HQ**.

---

## 2. ER Model & Database Design *(Rubric: 4 Marks)*

### Textbook Chen Notation ER Diagram (Entities, Relationships & Attribute Ovals)
> **Chen Symbol Legend (DBMS 3rd Sem Standard):**  
> • **Rectangle** `[ENTITY]` = Strong Entity  
> • **Double-Bordered Rectangle** `[[WEAK ENTITY]]` = Weak / Dependent Entity  
> • **Diamond** `{relationship}` = Relationship (`1`, `N`, `M` cardinalities on edges)  
> • **Oval / Pill** `([attribute])` = Attribute (`PK:` = Key Attribute, `UK:` = Candidate Key)  
> • **Double-Bordered Oval** `((attribute))` = Derived / Multivalued Attribute

```mermaid
flowchart TB
    %% Strong Entities
    HC["HOTEL_CHAINS"]
    HB["HOTEL_BRANCHES"]
    G["GUESTS"]
    REST["RESTAURANTS"]

    %% Weak / Dependent Entities
    DEPT[["DEPARTMENTS"]]
    STAFF[["STAFF"]]
    RT[["ROOM_TYPES"]]
    RM[["ROOMS"]]
    BK[["BOOKINGS"]]
    INV[["INVOICES"]]
    PAY[["PAYMENTS"]]
    TBL[["RESTAURANT_TABLES"]]
    TR[["TABLE_RESERVATIONS"]]
    TASK[["SERVICE_TASKS"]]
    REV[["REVIEWS"]]
    PR[["PAYROLL_RECORDS"]]

    %% Key & Attribute Ovals (Representative Syllabus Attributes)
    HC_PK(["PK: chain_id"]) --- HC
    HC_NAME(["UK: name"]) --- HC
    HC_HQ(["hq_city"]) --- HC

    HB_PK(["PK: branch_id"]) --- HB
    HB_NAME(["name"]) --- HB
    HB_LOC(["city, state, lat, lng"]) --- HB
    HB_ECO(["eco_certified, is_active"]) --- HB

    G_PK(["PK: guest_id"]) --- G
    G_EMAIL(["UK: email"]) --- G
    G_TIER(["loyalty_tier"]) --- G

    BK_PK(["PK: booking_id"]) --- BK
    BK_CODE(("booking_code [derived]")) --- BK
    BK_DATES(["check_in, check_out"]) --- BK
    BK_CH(["booking_channel"]) --- BK

    INV_PK(["PK: invoice_id"]) --- INV
    INV_TOT(("grand_total, balance_due [derived]")) --- INV
    INV_FEE(["cancellation_fee, refund_amount"]) --- INV

    PAY_PK(["PK: payment_id"]) --- PAY
    PAY_METH(["payment_method, tx_type"]) --- PAY

    ST_PK(["PK: staff_id"]) --- STAFF
    ST_ROLE(["role, employment_status"]) --- STAFF

    PR_PK(["PK: payroll_id"]) --- PR
    PR_NET(("net_pay_inr [derived]")) --- PR

    %% Relationships (Diamonds with 1:N / 1:1 / M:N Cardinalities)
    R_OWNS{"owns"}
    R_HAS_DEPT{"contains"}
    R_DEFINES{"defines"}
    R_CAT{"categorizes"}
    R_EMPLOYS{"employs"}
    R_PLACES{"places"}
    R_RESERVES_RM{"allocated"}
    R_GEN{"generates"}
    R_SETTLES{"settled_via"}
    R_RATED{"rated_by"}
    R_OPERATES{"operates"}
    R_HAS_TBL{"contains"}
    R_BOOKS_TBL{"reserves"}
    R_SCHED{"schedules"}
    R_RECEIVES_PAY{"receives"}

    HC ---|"1"| R_OWNS ---|"N"| HB
    HB ---|"1"| R_HAS_DEPT ---|"N"| DEPT
    HB ---|"1"| R_DEFINES ---|"N"| RT
    RT ---|"1"| R_CAT ---|"N"| RM
    DEPT ---|"1"| R_EMPLOYS ---|"N"| STAFF
    G ---|"1"| R_PLACES ---|"N"| BK
    RM ---|"1"| R_RESERVES_RM ---|"N"| BK
    BK ---|"1"| R_GEN ---|"1"| INV
    INV ---|"1"| R_SETTLES ---|"N"| PAY
    BK ---|"1"| R_RATED ---|"0..1"| REV
    HB ---|"1"| R_OPERATES ---|"N"| REST
    REST ---|"1"| R_HAS_TBL ---|"N"| TBL
    G ---|"1"| R_BOOKS_TBL ---|"N"| TR
    TBL ---|"1"| R_BOOKS_TBL
    HB ---|"1"| R_SCHED ---|"N"| TASK
    STAFF ---|"1"| R_RECEIVES_PAY ---|"N"| PR
```

### Complete Crow's-Foot ER Diagram (All 16 Entities & Full Attribute Lists)

```mermaid
erDiagram
    HOTEL_CHAINS {
        int chain_id PK
        varchar name UK
        varchar headquarters_city
        varchar sustainability_pledge
        timestamp created_at
    }

    HOTEL_BRANCHES {
        int branch_id PK
        int chain_id FK
        varchar name
        varchar city
        varchar state
        varchar address
        decimal latitude
        decimal longitude
        tinyint star_rating
        boolean eco_certified
        boolean is_active
        varchar gstin
    }

    DEPARTMENTS {
        int dept_id PK
        int branch_id FK
        varchar name
        enum dept_type UK
        decimal budget_inr
    }

    STAFF {
        int staff_id PK
        int chain_id FK
        int branch_id FK
        int dept_id FK
        varchar full_name
        varchar email UK
        varchar password_hash
        enum role
        enum employment_status
        time shift_start
        time shift_end
        decimal salary_inr
        timestamp terminated_at
    }

    ROOM_TYPES {
        int room_type_id PK
        int branch_id FK
        varchar type_name UK
        decimal base_price_inr
        tinyint max_occupancy
        json amenities_json
        int size_sqft
    }

    ROOMS {
        int room_id PK
        int branch_id FK
        int room_type_id FK
        varchar room_number UK
        tinyint floor_num
        enum status
    }

    GUESTS {
        int guest_id PK
        varchar full_name
        varchar email UK
        varchar password_hash
        varchar phone
        enum loyalty_tier
        timestamp created_at
    }

    BOOKINGS {
        int booking_id PK
        int guest_id FK
        int branch_id FK
        int room_id FK
        int booked_by_staff_id FK
        date check_in_date
        date check_out_date
        tinyint num_guests
        boolean eco_stay_opted
        decimal total_amount_inr
        enum booking_channel
        enum status
        timestamp created_at
    }

    INVOICES {
        int invoice_id PK
        int booking_id FK,UK
        decimal subtotal_inr
        decimal eco_discount_inr
        decimal loyalty_discount_inr
        decimal tax_inr
        decimal grand_total_inr
        decimal advance_paid_inr
        decimal balance_due_inr
        decimal cancellation_fee_inr
        decimal refund_amount_inr
        enum payment_status
        timestamp issued_at
    }

    PAYMENTS {
        int payment_id PK
        int invoice_id FK
        int booking_id FK
        int recorded_by_staff_id FK
        decimal amount_inr
        enum payment_method
        enum transaction_type
        timestamp paid_at
    }

    RESTAURANTS {
        int restaurant_id PK
        int branch_id FK
        varchar name
        varchar cuisine_type
        decimal avg_cost_for_two_inr
        time opening_time
        time closing_time
        int total_tables
        int total_capacity
        decimal rating
    }

    RESTAURANT_TABLES {
        int table_id PK
        int restaurant_id FK
        varchar table_number UK
        tinyint seating_capacity
        enum location_zone
    }

    TABLE_RESERVATIONS {
        int reservation_id PK
        int restaurant_id FK
        int table_id FK
        int guest_id FK
        date reservation_date
        varchar time_slot
        tinyint party_size
        enum status
        varchar special_requests
    }

    SERVICE_TASKS {
        int task_id PK
        int branch_id FK
        int room_id FK
        int dept_id FK
        int assigned_staff_id FK
        enum task_type
        enum priority
        enum status
        varchar notes
        timestamp completed_at
    }

    REVIEWS {
        int review_id PK
        int guest_id FK
        int branch_id FK
        int booking_id FK,UK
        tinyint rating
        text comment
        timestamp created_at
    }

    PAYROLL_RECORDS {
        int payroll_id PK
        int staff_id FK
        int branch_id FK
        varchar pay_month UK
        decimal base_salary_inr
        decimal bonus_inr
        decimal deductions_inr
        decimal net_pay_inr
        enum status
        timestamp paid_at
    }

    %% Identifying (Existence-Dependent / Weak) & Non-Identifying Relationships
    HOTEL_CHAINS ||--|{ HOTEL_BRANCHES : "owns (1:N, total)"
    HOTEL_CHAINS ||--o{ STAFF : "employs_chain_admin (1:N, partial)"
    HOTEL_BRANCHES ||--|{ DEPARTMENTS : "contains (1:N, total)"
    HOTEL_BRANCHES ||--|{ ROOM_TYPES : "defines (1:N, total)"
    HOTEL_BRANCHES ||--|{ ROOMS : "houses (1:N, total)"
    HOTEL_BRANCHES ||--o{ RESTAURANTS : "operates (1:N, partial)"
    HOTEL_BRANCHES ||--o{ BOOKINGS : "receives (1:N, partial)"
    HOTEL_BRANCHES ||--o{ SERVICE_TASKS : "schedules (1:N, partial)"
    HOTEL_BRANCHES ||--o{ REVIEWS : "collects (1:N, partial)"
    HOTEL_BRANCHES ||--o{ PAYROLL_RECORDS : "disburses (1:N, partial)"

    DEPARTMENTS ||--o{ STAFF : "employs (1:N, partial)"
    DEPARTMENTS ||--o{ SERVICE_TASKS : "owns_tasks (1:N, partial)"

    ROOM_TYPES ||--|{ ROOMS : "categorizes (1:N, total)"
    ROOMS ||--o{ BOOKINGS : "reserved_in (1:N, partial)"
    ROOMS ||--o{ SERVICE_TASKS : "serviced_by (1:N, partial)"

    GUESTS ||--o{ BOOKINGS : "places (1:N, partial)"
    GUESTS ||--o{ TABLE_RESERVATIONS : "reserves (1:N, partial)"
    GUESTS ||--o{ REVIEWS : "authors (1:N, partial)"

    BOOKINGS ||--|| INVOICES : "generates (1:1, total)"
    BOOKINGS ||--o| REVIEWS : "rated_by (1:0..1, partial)"
    BOOKINGS ||--o{ PAYMENTS : "tracks (1:N, partial)"
    INVOICES ||--|{ PAYMENTS : "settled_via (1:N, total)"

    STAFF ||--o{ BOOKINGS : "records_walkin (1:N, partial)"
    STAFF ||--o{ PAYMENTS : "collects (1:N, partial)"
    STAFF ||--o{ SERVICE_TASKS : "assigned_to (1:N, partial)"
    STAFF ||--|{ PAYROLL_RECORDS : "receives (1:N, total)"

    RESTAURANTS ||--|{ RESTAURANT_TABLES : "contains (1:N, total)"
    RESTAURANTS ||--o{ TABLE_RESERVATIONS : "hosts (1:N, partial)"
    RESTAURANT_TABLES ||--o{ TABLE_RESERVATIONS : "allocated_for (1:N, partial)"
```

### DBMS Syllabus ER Concepts Applied
| ER Concept | Implementation in StayGrid |
| :--- | :--- |
| **Strong (Independent) Entities** | `HOTEL_CHAINS`, `GUESTS` (exist independently without a parent foreign key). |
| **Weak / Dependent Entities** | `INVOICES` (dependent on `BOOKINGS`), `PAYMENTS` (dependent on `INVOICES`), `REVIEWS` (dependent on `BOOKINGS`), `ROOMS` (dependent on `HOTEL_BRANCHES` & `ROOM_TYPES`), `RESTAURANT_TABLES` (dependent on `RESTAURANTS`), `PAYROLL_RECORDS` (dependent on `STAFF`), `DEPARTMENTS` (dependent on `HOTEL_BRANCHES`). |
| **Associative (M:N Resolution) Entities** | `BOOKINGS` resolves the Many-to-Many (`M:N`) relationship between `GUESTS` and `ROOMS`; `TABLE_RESERVATIONS` resolves `M:N` between `GUESTS` and `RESTAURANT_TABLES`. |
| **Key & Candidate Attributes** | Primary Keys (`PK`), Foreign Keys (`FK`), and Unique Candidate Keys (`UK`) such as `guests.email`, `staff.email`, `(branch_id, room_number)`, `(staff_id, pay_month)`. |
| **Composite & Derived Attributes** | Composite location (`address`, `city`, `state`, `latitude`, `longitude`); Derived attributes (`booking_code = SG-YYYY-XXXXXX`, `net_pay_inr = base + bonus - deductions`, `grand_total_inr`, `balance_due_inr`). |
| **Cardinality & Participation** | `1:1` (`BOOKINGS`–`INVOICES`, total participation `\|\|--\|\|`), `1:0..1` (`BOOKINGS`–`REVIEWS`, partial `\|\|--o\|`), `1:N` total (`HOTEL_BRANCHES`–`ROOMS`, `\|\|--\|{`), and `1:N` partial (`GUESTS`–`BOOKINGS`, `\|\|--o{`). |

---

## 3. Normalization & Relational Schema (Up to 3NF) *(Rubric: 3 Marks)*

### Relational Schema Diagram (Primary Keys & Foreign Key Pointers)

```mermaid
flowchart LR
    HC["hotel_chains\nPK: chain_id\nUK: name | hq_city, pledge"]
    HB["hotel_branches\nPK: branch_id | FK: chain_id\nname, city, state, lat, lng, star_rating, eco_certified, is_active"]
    DEPT["departments\nPK: dept_id | FK: branch_id\nUK: (branch_id, dept_type) | name, budget"]
    STAFF["staff\nPK: staff_id | FK: chain_id, branch_id, dept_id\nUK: email | role, employment_status, salary"]
    RT["room_types\nPK: room_type_id | FK: branch_id\nUK: (branch_id, type_name) | base_price, max_occ"]
    RM["rooms\nPK: room_id | FK: branch_id, room_type_id\nUK: (branch_id, room_number) | status"]
    G["guests\nPK: guest_id\nUK: email | full_name, phone, loyalty_tier"]
    BK["bookings\nPK: booking_id | FK: guest_id, branch_id, room_id, booked_by_staff_id\ncheck_in, check_out, channel, status"]
    INV["invoices\nPK: invoice_id | FK/UK: booking_id\nsubtotal, eco_disc, loyalty_disc, tax, grand_total, adv_paid, bal_due, fee, refund, status"]
    PAY["payments\nPK: payment_id | FK: invoice_id, booking_id, recorded_by_staff_id\namount, method, tx_type, paid_at"]
    REST["restaurants\nPK: restaurant_id | FK: branch_id\nname, cuisine, cost_for_two, capacity"]
    TBL["restaurant_tables\nPK: table_id | FK: restaurant_id\nUK: (restaurant_id, table_number) | capacity, zone"]
    TR["table_reservations\nPK: reservation_id | FK: restaurant_id, table_id, guest_id\nres_date, time_slot, party_size, status"]
    TASK["service_tasks\nPK: task_id | FK: branch_id, room_id, dept_id, assigned_staff_id\ntask_type, priority, status"]
    REV["reviews\nPK: review_id | FK: guest_id, branch_id | FK/UK: booking_id\nrating, comment"]
    PR["payroll_records\nPK: payroll_id | FK: staff_id, branch_id\nUK: (staff_id, pay_month) | base_salary, bonus, deductions, net_pay, status"]

    HB -->|"FK chain_id (CASCADE)"| HC
    DEPT -->|"FK branch_id (CASCADE)"| HB
    STAFF -->|"FK chain_id (SET NULL)"| HC
    STAFF -->|"FK branch_id (CASCADE)"| HB
    STAFF -->|"FK dept_id (CASCADE)"| DEPT
    RT -->|"FK branch_id (CASCADE)"| HB
    RM -->|"FK branch_id (CASCADE)"| HB
    RM -->|"FK room_type_id (CASCADE)"| RT
    BK -->|"FK guest_id (RESTRICT)"| G
    BK -->|"FK branch_id (RESTRICT)"| HB
    BK -->|"FK room_id (RESTRICT)"| RM
    BK -->|"FK booked_by_staff_id (SET NULL)"| STAFF
    INV -->|"FK booking_id (CASCADE)"| BK
    PAY -->|"FK invoice_id (CASCADE)"| INV
    PAY -->|"FK booking_id (CASCADE)"| BK
    PAY -->|"FK recorded_by_staff_id (SET NULL)"| STAFF
    REST -->|"FK branch_id (CASCADE)"| HB
    TBL -->|"FK restaurant_id (CASCADE)"| REST
    TR -->|"FK restaurant_id (CASCADE)"| REST
    TR -->|"FK table_id (CASCADE)"| TBL
    TR -->|"FK guest_id (RESTRICT)"| G
    TASK -->|"FK branch_id, dept_id (CASCADE)"| DEPT
    TASK -->|"FK room_id, staff_id (SET NULL)"| RM
    REV -->|"FK guest_id, branch_id, booking_id (CASCADE)"| BK
    PR -->|"FK staff_id (CASCADE)"| STAFF
    PR -->|"FK branch_id (CASCADE)"| HB
```

### Normalization Justification (1NF → 2NF → 3NF)

All **16 tables** are normalized to **Third Normal Form (3NF)**:
- **1NF:** All columns hold atomic values (e.g., `room_number`, `time_slot`, `pay_month`); repeating room amenities are stored cleanly per `room_type_id`.
- **2NF:** Every table uses a single-column surrogate Primary Key (`AUTO_INCREMENT`), eliminating partial dependencies.
- **3NF:** Non-key attributes depend *only* on the Primary Key (e.g., `base_price_inr` and `max_occupancy` live in `room_types`, not `rooms`; `city` and `latitude/longitude` live in `hotel_branches`, not `bookings`; `subtotal_inr`, `tax_inr`, `cancellation_fee_inr` live in `invoices`, not `bookings`).

| # | Table Name | Primary Key | Foreign Keys | Key Attributes & Constraints |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `hotel_chains` | `chain_id` | — | `name` (`UNIQUE`), `headquarters_city`, `sustainability_pledge` |
| 2 | `hotel_branches` | `branch_id` | `chain_id` → `hotel_chains` | `name`, `city`, `state`, `address`, `latitude`, `longitude`, `star_rating` (`CHECK 1..5`), `eco_certified`, `gstin` |
| 3 | `departments` | `dept_id` | `branch_id` → `hotel_branches` | `name`, `dept_type` (`ENUM`), `budget_inr` (`CHECK >= 0`), `UNIQUE(branch_id, dept_type)` |
| 4 | `staff` | `staff_id` | `chain_id` → `hotel_chains`, `branch_id` → `hotel_branches`, `dept_id` → `departments` | `email` (`UNIQUE`), `password_hash`, `role` (`6-tier ENUM`), `employment_status` (`ACTIVE`/`ON_LEAVE`/`TERMINATED`), `salary_inr` (`CHECK > 0`) |
| 5 | `room_types` | `room_type_id` | `branch_id` → `hotel_branches` | `type_name`, `base_price_inr` (`CHECK > 0`), `max_occupancy` (`CHECK 1..10`), `size_sqft`, `UNIQUE(branch_id, type_name)` |
| 6 | `rooms` | `room_id` | `branch_id` → `hotel_branches`, `room_type_id` → `room_types` | `room_number`, `floor_num`, `status` (`AVAILABLE`/`OCCUPIED`/`DIRTY`/`MAINTENANCE`), `UNIQUE(branch_id, room_number)` |
| 7 | `guests` | `guest_id` | — | `full_name`, `email` (`UNIQUE`), `password_hash` (`NULL` allowed for guest checkout), `phone`, `loyalty_tier` |
| 8 | `bookings` | `booking_id` | `guest_id` → `guests`, `branch_id` → `hotel_branches`, `room_id` → `rooms`, `booked_by_staff_id` → `staff` | `check_in_date`, `check_out_date` (`CHECK check_out > check_in`), `eco_stay_opted`, `booking_channel` (`ONLINE`/`WALK_IN`/`PHONE`), `status` |
| 9 | `invoices` | `invoice_id` | `booking_id` → `bookings` (`UNIQUE`) | `subtotal_inr`, `tax_inr`, `eco_discount_inr`, `grand_total_inr`, `advance_paid_inr`, `balance_due_inr`, `cancellation_fee_inr`, `refund_amount_inr`, `payment_status` |
| 10 | `payments` | `payment_id` | `invoice_id` → `invoices`, `booking_id` → `bookings`, `recorded_by_staff_id` → `staff` | `amount_inr`, `payment_method` (`UPI`/`CARD`/`CASH`/`NET_BANKING`), `transaction_type` (`ADVANCE`/`SETTLEMENT`/`SERVICE_CHARGE`/`REFUND`), `paid_at` |
| 11 | `restaurants` | `restaurant_id` | `branch_id` → `hotel_branches` | `name`, `cuisine_type`, `avg_cost_for_two_inr`, `opening_time`, `closing_time`, `total_tables`, `total_capacity`, `rating` |
| 12 | `restaurant_tables` | `table_id` | `restaurant_id` → `restaurants` | `table_number`, `seating_capacity` (`CHECK 1..20`), `location_zone`, `UNIQUE(restaurant_id, table_number)` |
| 13 | `table_reservations` | `reservation_id` | `restaurant_id` → `restaurants`, `table_id` → `restaurant_tables`, `guest_id` → `guests` | `reservation_date`, `time_slot`, `party_size` (`CHECK > 0`), `status`, `special_requests` |
| 14 | `service_tasks` | `task_id` | `branch_id`, `room_id`, `dept_id`, `assigned_staff_id` | `task_type` (`HOUSEKEEPING`/`MAINTENANCE`/`ROOM_SERVICE`), `priority`, `status`, `notes`, `completed_at` |
| 15 | `reviews` | `review_id` | `guest_id`, `branch_id`, `booking_id` (`UNIQUE`) | `rating` (`CHECK 1..5`), `comment`, `created_at` |
| 16 | `payroll_records` | `payroll_id` | `staff_id` → `staff`, `branch_id` → `hotel_branches` | `pay_month`, `base_salary_inr`, `bonus_inr`, `deductions_inr`, `net_pay_inr`, `status` (`PENDING`/`PAID`), `UNIQUE(staff_id, pay_month)` |

---

## 4. Database Implementation (MySQL 8.0 Features) *(Rubric: 3 Marks)*

- **Triggers (`backend/db/schema.sql`):**
  1. `trg_booking_status_sync` (`AFTER UPDATE ON bookings`): Automatically updates `rooms.status = 'OCCUPIED'` on `CHECKED_IN`, and on `CHECKED_OUT` sets `rooms.status = 'DIRTY'` and auto-inserts a `HIGH` priority `HOUSEKEEPING` row into `service_tasks`.
  2. `trg_booking_cancel_invoice` (`AFTER UPDATE ON bookings`): Automatically syncs `invoices.payment_status = 'REFUNDED'` when a booking is `CANCELLED`.
- **Views (`backend/db/schema.sql`):**
  1. `vw_ml_daily_occupancy`: Aggregates daily branch occupancy %, booking count, average value, daily revenue, and eco-stay ratio for the Scikit-Learn ML model.
  2. `vw_branch_performance`: Joins `hotel_branches`, `rooms`, `bookings`, `invoices`, and `reviews` for branch KPIs.
  3. `vw_branch_payroll_vs_revenue`: Compares branch payroll disbursements against gross branch revenue for fair-wage equity analysis.
- **ACID Transactions & Concurrency Control:** All room bookings (`POST /api/bookings`, `POST /api/bookings/walk-in`) and table reservations (`POST /api/dining/reservations`) use `SELECT ... FOR UPDATE` inside `db_transaction()` to prevent double-booking race conditions.

---

## 5. SQL Query Implementation *(Rubric: 4 Marks)*

All queries use raw parameterized `PyMySQL` (`%s` placeholders—zero ORM). Every analytics card in the UI includes a **"View SQL"** modal for viva inspection:

1. **Haversine GPS Proximity Search (`discovery.py`):**
   ```sql
   SELECT hb.branch_id, hb.name, hb.city,
          ROUND((6371 * ACOS(LEAST(1.0, COS(RADIANS(%s)) * COS(RADIANS(hb.latitude))
          * COS(RADIANS(hb.longitude) - RADIANS(%s)) + SIN(RADIANS(%s)) * SIN(RADIANS(hb.latitude))))), 2) AS distance_km,
          COALESCE(MIN(rt.base_price_inr), 0) AS starting_price_inr
   FROM hotel_branches hb
   LEFT JOIN room_types rt ON hb.branch_id = rt.branch_id
   GROUP BY hb.branch_id
   HAVING distance_km <= %s
   ORDER BY distance_km ASC;
   ```
2. **High-Value Guests — Nested Subquery (`analytics.py`):**
   ```sql
   SELECT g.guest_id, g.full_name, g.loyalty_tier,
          COUNT(b.booking_id) AS stay_count,
          ROUND(SUM(i.grand_total_inr), 2) AS lifetime_spend_inr
   FROM guests g
   JOIN bookings b ON g.guest_id = b.guest_id
   JOIN invoices i ON b.booking_id = i.booking_id
   WHERE b.status != 'CANCELLED'
   GROUP BY g.guest_id, g.full_name, g.loyalty_tier
   HAVING lifetime_spend_inr > (
       SELECT COALESCE(AVG(sub.guest_total), 0)
       FROM (
           SELECT SUM(i2.grand_total_inr) AS guest_total
           FROM bookings b2
           JOIN invoices i2 ON b2.booking_id = i2.booking_id
           WHERE b2.status != 'CANCELLED'
           GROUP BY b2.guest_id
       ) sub
   )
   ORDER BY lifetime_spend_inr DESC LIMIT 10;
   ```
3. **Room Category Utilization — `LEFT JOIN` Aggregation (`analytics.py`):** Computes inventory count, total bookings, and `DATEDIFF(check_out_date, check_in_date)` room-nights sold per room type.
4. **Branch Revenue & Peak Dining Slots (`analytics.py`):** Multi-table `JOIN` with `GROUP BY` and `ORDER BY` across `bookings`, `invoices`, and `table_reservations`.

---

## 6. Data Analytics, Societal Impact, ML & Architecture *(Rubric: 7 Marks)*

### Sustainability, Customer Analytics & Societal Impact
- **Eco-Stay Resource Conservation & Audit Trail:** Guests opting into Eco-Stay receive an **8% discount** and skip daily linen changes, saving **140L water**, **8.5 kWh energy**, and **1.2 kg food waste** per room-night—tracked live from MySQL `bookings` (`GET /api/analytics/sustainability`). Every KPI card displays the exact `eco_nights × factor` formula and includes an expandable **Trace Real Eco Bookings** audit table showing the underlying bookings.
- **Customer Personal Analytics & Loyalty (`GET /api/bookings/my-analytics`):** Authenticated guests see live SQL aggregates of their completed/active stays, room-nights, dining reservations, total spend & savings, personal water/energy saved, city-by-city travel breakdown, and loyalty tier progress (`BRONZE → SILVER → GOLD → PLATINUM`).
- **SQL-Backed Personalized Discovery (`GET /api/discovery/recommendations`):** Logged-in guests receive tailored **"Recommended For You"** properties derived from their past visited cities, Eco-Stay preference, and verified guest ratings.
- **Fair-Wage Equity (`vw_branch_payroll_vs_revenue`):** Measures `payroll_to_revenue_pct` across branches to ensure sustainable staff compensation alongside branch profitability.

### Machine Learning, Multi-Dimensional Forecasting & Geospatial Stack
- **Multi-Dimensional Occupancy & Revenue Forecasting (`ml_engine.py`):** Trains a **Scikit-Learn `RandomForestRegressor`** directly on MySQL view `vw_ml_daily_occupancy` (`branch_id`, `star_rating`, `eco_certified`, `day_of_week`, `month_num`) to provide:
  - **Daily (90d)** & **Monthly (12m)** occupancy and revenue projections
  - **Day-of-Week (`Mon–Sun`)** demand tiers (`PEAK`, `STEADY`, `SOFT`) and weekday/weekend rate splits
  - **Seasonal Breakdown** across Indian hospitality windows (`Peak Winter Nov–Feb`, `Summer Holiday Mar–Jun`, `Monsoon Value Jul–Sep`, `Festive Shoulder Oct`)
  - **Locality & Peer Benchmarking** comparing projected 30d occupancy, ADR, and revenue across chain/platform properties
  - **Actionable Revenue Recommendations** with one-click dynamic pricing multipliers (`PATCH /api/analytics/apply-pricing`). Newly onboarded hotels with `< 14` days of history honestly display `"Collecting Real Hotel History (N/14 days)"` with zero fabricated data.
- **Role-Scoped ERP & Room Inventory (`operations.py`):** `CHAIN_ADMIN` and `BRANCH_MANAGER` land directly on **Analytics & Forecasts**, with dedicated **Departments**, **Staff Roster**, **Service Tasks**, **Money Flow**, **Payroll**, and **Room Pricing & Inventory** (`POST /api/operations/room-types`, `POST /api/operations/room-types/{id}/rooms`) tabs.
- **Interactive Maps & Geocoding (`MapView.tsx`, `PartnerRegisterPage.tsx`):** Uses **Leaflet + OpenStreetMap** tiles with custom INR Price Pill markers (`₹6,300`) and **OpenStreetMap Nominatim** forward/reverse geocoding for smart address & GPS pin-picking.

### 6-Tier Role-Based Access Control (RBAC) & Financial Flows
| Role | Scope | Permissions |
| :--- | :--- | :--- |
| `PLATFORM_ADMIN` | All Chains & Branches | Platform-wide branches, hotel onboarding, room pricing, HR, payroll, cash register, analytics & ML |
| `CHAIN_ADMIN` | Own `chain_id` | Own chain's branches, room pricing, HR, payroll, cash register, analytics & ML (`403` on other chains) |
| `BRANCH_MANAGER` | Own `branch_id` | Read-only timeline, room pricing, HR, payroll, cash register, service tasks, branch analytics & ML |
| `DEPT_HEAD` *(HR)* | Own `branch_id` | Hire & soft-terminate `FRONT_DESK`/`STAFF`, generate & pay monthly payroll, manage service tasks |
| `FRONT_DESK` | Own `branch_id` | Front Desk Timeline, Walk-In/Phone bookings, Check-In/Out (early checkout supported), 80% balance collection |
| `STAFF` | Own `branch_id` + `dept_id` | View & complete assigned department service tasks |

---

## 7. Demonstration & Viva Guide *(Rubric: 2 Marks)*

### Local Setup & Run
```bash
# 1. Load MySQL Schema & Seed Data
mysql -u root < backend/db/schema.sql
cd backend && .venv/bin/python db/seed.py

# 2. Start FastAPI Backend (Port 8000)
.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# 3. Start React Frontend (Port 5173)
cd ../frontend && npm run dev
```

### Demo Credentials (Password for all: `demo1234`)
| Portal | Role | Email |
| :--- | :--- | :--- |
| **Customer Portal** (`/login`) | Guest | `guest1@example.in` |
| **ERP Portal** (`/erp/login`) | Platform Super Admin | `platform@staygrid.in` |
| **ERP Portal** (`/erp/login`) | Chain Admin (Chain #1) | `admin@staygrid.in` |
| **ERP Portal** (`/erp/login`) | Branch Manager | `manager@staygrid.in` |
| **ERP Portal** (`/erp/login`) | Department Head (HR) | `depthead@staygrid.in` |
| **ERP Portal** (`/erp/login`) | Front Desk | `frontdesk@staygrid.in` |
| **ERP Portal** (`/erp/login`) | Staff | `staff@staygrid.in` |

### Automated Verification
- **Backend (`pytest`):** `25 passed` covering ACID booking overlap prevention, triggers, `422` validation, `429` rate limiting, `PAY_AT_HOTEL` 20% advance + `/settle`, `PLATFORM_ADMIN` vs `CHAIN_ADMIN` scoping, `DEPT_HEAD` HR/Payroll, tiered cancellation fees, 3 property types, dining host desk, guest personal analytics, personalized recommendations, and multi-dimensional ML forecasting.
- **Frontend:** `npm run typecheck` (`0` errors) and `npm run build` (`vite build` passing).
