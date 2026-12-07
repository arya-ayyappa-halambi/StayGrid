-- StayGrid: Multi-Branch Hotel & Dining Management System
-- MySQL 8.0 Schema (14 Tables in 3NF, Constraints, Triggers, Views)

CREATE DATABASE IF NOT EXISTS staygrid_db;
USE staygrid_db;

SET FOREIGN_KEY_CHECKS = 0;

DROP VIEW IF EXISTS vw_branch_payroll_vs_revenue;
DROP VIEW IF EXISTS vw_ml_daily_occupancy;
DROP VIEW IF EXISTS vw_branch_performance;

DROP TABLE IF EXISTS payroll_records;
DROP TABLE IF EXISTS payments;
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS service_tasks;
DROP TABLE IF EXISTS table_reservations;
DROP TABLE IF EXISTS restaurant_tables;
DROP TABLE IF EXISTS restaurants;
DROP TABLE IF EXISTS invoices;
DROP TABLE IF EXISTS bookings;
DROP TABLE IF EXISTS guests;
DROP TABLE IF EXISTS rooms;
DROP TABLE IF EXISTS room_types;
DROP TABLE IF EXISTS staff;
DROP TABLE IF EXISTS departments;
DROP TABLE IF EXISTS hotel_branches;
DROP TABLE IF EXISTS hotel_chains;

SET FOREIGN_KEY_CHECKS = 1;

-- 1. Hotel Chains
CREATE TABLE hotel_chains (
    chain_id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    headquarters_city VARCHAR(80) NOT NULL,
    sustainability_pledge VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Hotel Branches
CREATE TABLE hotel_branches (
    branch_id INT AUTO_INCREMENT PRIMARY KEY,
    chain_id INT NOT NULL,
    name VARCHAR(150) NOT NULL,
    city VARCHAR(80) NOT NULL,
    state VARCHAR(80) NOT NULL,
    address VARCHAR(255) NOT NULL,
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(10, 7) NOT NULL,
    star_rating TINYINT NOT NULL CHECK (star_rating BETWEEN 1 AND 5),
    property_type ENUM('STAY_ONLY', 'DINING_ONLY', 'STAY_AND_DINING') NOT NULL DEFAULT 'STAY_AND_DINING',
    eco_certified BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    gstin VARCHAR(32) DEFAULT NULL,
    contact_phone VARCHAR(20) NOT NULL,
    image_url VARCHAR(500) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_branch_chain FOREIGN KEY (chain_id) REFERENCES hotel_chains(chain_id) ON DELETE CASCADE,
    INDEX idx_branch_city (city),
    INDEX idx_branch_geo (latitude, longitude)
) ENGINE=InnoDB;

-- 3. Departments
CREATE TABLE departments (
    dept_id INT AUTO_INCREMENT PRIMARY KEY,
    branch_id INT NOT NULL,
    name VARCHAR(100) NOT NULL,
    dept_type ENUM('FRONT_DESK', 'HOUSEKEEPING', 'F_AND_B', 'MAINTENANCE', 'MANAGEMENT') NOT NULL,
    budget_inr DECIMAL(12, 2) NOT NULL CHECK (budget_inr >= 0),
    CONSTRAINT fk_dept_branch FOREIGN KEY (branch_id) REFERENCES hotel_branches(branch_id) ON DELETE CASCADE,
    UNIQUE KEY uq_branch_dept (branch_id, dept_type)
) ENGINE=InnoDB;

-- 4. Staff
CREATE TABLE staff (
    staff_id INT AUTO_INCREMENT PRIMARY KEY,
    chain_id INT DEFAULT NULL,
    branch_id INT NOT NULL,
    dept_id INT NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('PLATFORM_ADMIN', 'CHAIN_ADMIN', 'BRANCH_MANAGER', 'FRONT_DESK', 'DEPT_HEAD', 'STAFF') NOT NULL,
    employment_status ENUM('ACTIVE', 'ON_LEAVE', 'TERMINATED') NOT NULL DEFAULT 'ACTIVE',
    terminated_at TIMESTAMP NULL DEFAULT NULL,
    shift_start TIME NOT NULL,
    shift_end TIME NOT NULL,
    salary_inr DECIMAL(10, 2) NOT NULL CHECK (salary_inr > 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT fk_staff_chain FOREIGN KEY (chain_id) REFERENCES hotel_chains(chain_id) ON DELETE SET NULL,
    CONSTRAINT fk_staff_branch FOREIGN KEY (branch_id) REFERENCES hotel_branches(branch_id) ON DELETE CASCADE,
    CONSTRAINT fk_staff_dept FOREIGN KEY (dept_id) REFERENCES departments(dept_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 5. Room Types
CREATE TABLE room_types (
    room_type_id INT AUTO_INCREMENT PRIMARY KEY,
    branch_id INT NOT NULL,
    type_name VARCHAR(80) NOT NULL,
    base_price_inr DECIMAL(10, 2) NOT NULL CHECK (base_price_inr > 0),
    max_occupancy TINYINT NOT NULL CHECK (max_occupancy BETWEEN 1 AND 10),
    amenities_json JSON NOT NULL,
    size_sqft INT NOT NULL CHECK (size_sqft > 0),
    CONSTRAINT fk_roomtype_branch FOREIGN KEY (branch_id) REFERENCES hotel_branches(branch_id) ON DELETE CASCADE,
    UNIQUE KEY uq_branch_roomtype (branch_id, type_name)
) ENGINE=InnoDB;

-- 6. Rooms
CREATE TABLE rooms (
    room_id INT AUTO_INCREMENT PRIMARY KEY,
    branch_id INT NOT NULL,
    room_type_id INT NOT NULL,
    room_number VARCHAR(20) NOT NULL,
    floor_num TINYINT NOT NULL CHECK (floor_num >= 0),
    status ENUM('AVAILABLE', 'OCCUPIED', 'DIRTY', 'MAINTENANCE') NOT NULL DEFAULT 'AVAILABLE',
    CONSTRAINT fk_room_branch FOREIGN KEY (branch_id) REFERENCES hotel_branches(branch_id) ON DELETE CASCADE,
    CONSTRAINT fk_room_type FOREIGN KEY (room_type_id) REFERENCES room_types(room_type_id) ON DELETE CASCADE,
    UNIQUE KEY uq_branch_room_num (branch_id, room_number)
) ENGINE=InnoDB;

-- 7. Guests
CREATE TABLE guests (
    guest_id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    password_hash VARCHAR(255) DEFAULT NULL,
    phone VARCHAR(20) NOT NULL,
    loyalty_tier ENUM('BRONZE', 'SILVER', 'GOLD', 'PLATINUM') NOT NULL DEFAULT 'BRONZE',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 8. Bookings
CREATE TABLE bookings (
    booking_id INT AUTO_INCREMENT PRIMARY KEY,
    guest_id INT NOT NULL,
    branch_id INT NOT NULL,
    room_id INT NOT NULL,
    check_in_date DATE NOT NULL,
    check_out_date DATE NOT NULL,
    num_guests TINYINT NOT NULL CHECK (num_guests >= 1),
    eco_stay_opted BOOLEAN NOT NULL DEFAULT FALSE,
    total_amount_inr DECIMAL(12, 2) NOT NULL CHECK (total_amount_inr >= 0),
    booking_channel ENUM('ONLINE', 'WALK_IN', 'PHONE') NOT NULL DEFAULT 'ONLINE',
    booked_by_staff_id INT DEFAULT NULL,
    status ENUM('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED') NOT NULL DEFAULT 'CONFIRMED',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_booking_dates CHECK (check_out_date > check_in_date),
    CONSTRAINT fk_booking_guest FOREIGN KEY (guest_id) REFERENCES guests(guest_id) ON DELETE RESTRICT,
    CONSTRAINT fk_booking_branch FOREIGN KEY (branch_id) REFERENCES hotel_branches(branch_id) ON DELETE RESTRICT,
    CONSTRAINT fk_booking_room FOREIGN KEY (room_id) REFERENCES rooms(room_id) ON DELETE RESTRICT,
    CONSTRAINT fk_booking_staff FOREIGN KEY (booked_by_staff_id) REFERENCES staff(staff_id) ON DELETE SET NULL,
    INDEX idx_booking_dates (room_id, check_in_date, check_out_date),
    INDEX idx_booking_branch_status (branch_id, status)
) ENGINE=InnoDB;

-- 9. Invoices
CREATE TABLE invoices (
    invoice_id INT AUTO_INCREMENT PRIMARY KEY,
    booking_id INT NOT NULL UNIQUE,
    subtotal_inr DECIMAL(12, 2) NOT NULL CHECK (subtotal_inr >= 0),
    tax_inr DECIMAL(12, 2) NOT NULL CHECK (tax_inr >= 0),
    eco_discount_inr DECIMAL(12, 2) NOT NULL DEFAULT 0.00 CHECK (eco_discount_inr >= 0),
    loyalty_discount_inr DECIMAL(12, 2) NOT NULL DEFAULT 0.00 CHECK (loyalty_discount_inr >= 0),
    grand_total_inr DECIMAL(12, 2) NOT NULL CHECK (grand_total_inr >= 0),
    advance_paid_inr DECIMAL(12, 2) NOT NULL DEFAULT 0.00 CHECK (advance_paid_inr >= 0),
    balance_due_inr DECIMAL(12, 2) NOT NULL DEFAULT 0.00 CHECK (balance_due_inr >= 0),
    cancellation_fee_inr DECIMAL(12, 2) NOT NULL DEFAULT 0.00 CHECK (cancellation_fee_inr >= 0),
    refund_amount_inr DECIMAL(12, 2) NOT NULL DEFAULT 0.00 CHECK (refund_amount_inr >= 0),
    payment_status ENUM('PENDING', 'PARTIALLY_PAID', 'PAID', 'REFUNDED') NOT NULL DEFAULT 'PAID',
    issued_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_invoice_booking FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 15. Payments (Cash Flow & Ledger)
CREATE TABLE payments (
    payment_id INT AUTO_INCREMENT PRIMARY KEY,
    invoice_id INT NOT NULL,
    booking_id INT NOT NULL,
    amount_inr DECIMAL(12, 2) NOT NULL CHECK (amount_inr >= 0),
    payment_method ENUM('UPI', 'CARD', 'CASH', 'NET_BANKING') NOT NULL,
    transaction_type ENUM('ADVANCE', 'SETTLEMENT', 'SERVICE_CHARGE', 'REFUND') NOT NULL,
    recorded_by_staff_id INT DEFAULT NULL,
    paid_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_pay_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(invoice_id) ON DELETE CASCADE,
    CONSTRAINT fk_pay_booking FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE CASCADE,
    CONSTRAINT fk_pay_staff FOREIGN KEY (recorded_by_staff_id) REFERENCES staff(staff_id) ON DELETE SET NULL,
    INDEX idx_pay_method_type (payment_method, transaction_type)
) ENGINE=InnoDB;

-- 10. Restaurants
CREATE TABLE restaurants (
    restaurant_id INT AUTO_INCREMENT PRIMARY KEY,
    branch_id INT NOT NULL,
    name VARCHAR(150) NOT NULL,
    cuisine_type VARCHAR(80) NOT NULL,
    avg_cost_for_two_inr DECIMAL(10, 2) NOT NULL CHECK (avg_cost_for_two_inr > 0),
    opening_time TIME NOT NULL,
    closing_time TIME NOT NULL,
    total_tables INT NOT NULL CHECK (total_tables > 0),
    total_capacity INT NOT NULL CHECK (total_capacity > 0),
    rating DECIMAL(2, 1) NOT NULL DEFAULT 4.5 CHECK (rating BETWEEN 1.0 AND 5.0),
    image_url VARCHAR(500) NOT NULL,
    CONSTRAINT fk_rest_branch FOREIGN KEY (branch_id) REFERENCES hotel_branches(branch_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 11. Restaurant Tables
CREATE TABLE restaurant_tables (
    table_id INT AUTO_INCREMENT PRIMARY KEY,
    restaurant_id INT NOT NULL,
    table_number VARCHAR(20) NOT NULL,
    seating_capacity TINYINT NOT NULL CHECK (seating_capacity BETWEEN 1 AND 20),
    location_zone ENUM('INDOOR', 'OUTDOOR', 'ROOFTOP', 'PRIVATE') NOT NULL DEFAULT 'INDOOR',
    CONSTRAINT fk_table_rest FOREIGN KEY (restaurant_id) REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
    UNIQUE KEY uq_rest_table (restaurant_id, table_number)
) ENGINE=InnoDB;

-- 12. Table Reservations
CREATE TABLE table_reservations (
    reservation_id INT AUTO_INCREMENT PRIMARY KEY,
    restaurant_id INT NOT NULL,
    table_id INT NOT NULL,
    guest_id INT NOT NULL,
    reservation_date DATE NOT NULL,
    time_slot VARCHAR(20) NOT NULL,
    party_size TINYINT NOT NULL CHECK (party_size > 0),
    status ENUM('CONFIRMED', 'SEATED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'CONFIRMED',
    special_requests VARCHAR(255) DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_res_rest FOREIGN KEY (restaurant_id) REFERENCES restaurants(restaurant_id) ON DELETE CASCADE,
    CONSTRAINT fk_res_table FOREIGN KEY (table_id) REFERENCES restaurant_tables(table_id) ON DELETE CASCADE,
    CONSTRAINT fk_res_guest FOREIGN KEY (guest_id) REFERENCES guests(guest_id) ON DELETE RESTRICT,
    INDEX idx_res_slot (restaurant_id, reservation_date, time_slot)
) ENGINE=InnoDB;

-- 13. Service Tasks
CREATE TABLE service_tasks (
    task_id INT AUTO_INCREMENT PRIMARY KEY,
    branch_id INT NOT NULL,
    room_id INT DEFAULT NULL,
    dept_id INT NOT NULL,
    assigned_staff_id INT DEFAULT NULL,
    task_type ENUM('HOUSEKEEPING', 'MAINTENANCE', 'ROOM_SERVICE') NOT NULL,
    priority ENUM('LOW', 'MEDIUM', 'HIGH', 'URGENT') NOT NULL DEFAULT 'MEDIUM',
    status ENUM('PENDING', 'IN_PROGRESS', 'COMPLETED') NOT NULL DEFAULT 'PENDING',
    notes VARCHAR(255) DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_task_branch FOREIGN KEY (branch_id) REFERENCES hotel_branches(branch_id) ON DELETE CASCADE,
    CONSTRAINT fk_task_room FOREIGN KEY (room_id) REFERENCES rooms(room_id) ON DELETE SET NULL,
    CONSTRAINT fk_task_dept FOREIGN KEY (dept_id) REFERENCES departments(dept_id) ON DELETE CASCADE,
    CONSTRAINT fk_task_staff FOREIGN KEY (assigned_staff_id) REFERENCES staff(staff_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- 14. Reviews
CREATE TABLE reviews (
    review_id INT AUTO_INCREMENT PRIMARY KEY,
    guest_id INT NOT NULL,
    branch_id INT NOT NULL,
    booking_id INT NOT NULL UNIQUE,
    rating TINYINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_rev_guest FOREIGN KEY (guest_id) REFERENCES guests(guest_id) ON DELETE CASCADE,
    CONSTRAINT fk_rev_branch FOREIGN KEY (branch_id) REFERENCES hotel_branches(branch_id) ON DELETE CASCADE,
    CONSTRAINT fk_rev_booking FOREIGN KEY (booking_id) REFERENCES bookings(booking_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 16. Payroll Records (3NF HR & Fair-Wage Tracking)
CREATE TABLE payroll_records (
    payroll_id INT AUTO_INCREMENT PRIMARY KEY,
    staff_id INT NOT NULL,
    branch_id INT NOT NULL,
    pay_month VARCHAR(7) NOT NULL,
    base_salary_inr DECIMAL(10, 2) NOT NULL CHECK (base_salary_inr > 0),
    bonus_inr DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (bonus_inr >= 0),
    deductions_inr DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (deductions_inr >= 0),
    net_pay_inr DECIMAL(10, 2) NOT NULL CHECK (net_pay_inr >= 0),
    status ENUM('PENDING', 'PAID') NOT NULL DEFAULT 'PENDING',
    paid_at TIMESTAMP NULL DEFAULT NULL,
    CONSTRAINT fk_payrec_staff FOREIGN KEY (staff_id) REFERENCES staff(staff_id) ON DELETE CASCADE,
    CONSTRAINT fk_payrec_branch FOREIGN KEY (branch_id) REFERENCES hotel_branches(branch_id) ON DELETE CASCADE,
    UNIQUE KEY uq_staff_month (staff_id, pay_month)
) ENGINE=InnoDB;

-- ============================================================================
-- TRIGGERS
-- ============================================================================

DELIMITER $$

-- Trigger 1: Automatically sync room status on Check-In / Check-Out and auto-create housekeeping task
CREATE TRIGGER trg_booking_status_sync
AFTER UPDATE ON bookings
FOR EACH ROW
BEGIN
    DECLARE v_hk_dept_id INT DEFAULT NULL;

    IF NEW.status = 'CHECKED_IN' AND OLD.status != 'CHECKED_IN' THEN
        UPDATE rooms SET status = 'OCCUPIED' WHERE room_id = NEW.room_id;
    ELSEIF NEW.status = 'CHECKED_OUT' AND OLD.status != 'CHECKED_OUT' THEN
        UPDATE rooms SET status = 'DIRTY' WHERE room_id = NEW.room_id;

        SELECT dept_id INTO v_hk_dept_id
        FROM departments
        WHERE branch_id = NEW.branch_id AND dept_type = 'HOUSEKEEPING'
        LIMIT 1;

        IF v_hk_dept_id IS NOT NULL THEN
            INSERT INTO service_tasks (branch_id, room_id, dept_id, task_type, priority, status, notes)
            VALUES (NEW.branch_id, NEW.room_id, v_hk_dept_id, 'HOUSEKEEPING', 'HIGH', 'PENDING',
                    CONCAT('Auto-generated turnover cleaning for Booking #', NEW.booking_id));
        END IF;
    END IF;
END$$

-- Trigger 2: Automatically mark invoice as REFUNDED when booking is CANCELLED
CREATE TRIGGER trg_booking_cancel_invoice
AFTER UPDATE ON bookings
FOR EACH ROW
BEGIN
    IF NEW.status = 'CANCELLED' AND OLD.status != 'CANCELLED' THEN
        UPDATE invoices
        SET payment_status = 'REFUNDED'
        WHERE booking_id = NEW.booking_id;
    END IF;
END$$

DELIMITER ;

-- ============================================================================
-- VIEWS
-- ============================================================================

-- View 1: ML Training & Forecasting View (Daily Branch Occupancy & Revenue)
CREATE VIEW vw_ml_daily_occupancy AS
SELECT
    b.branch_id,
    hb.city,
    hb.star_rating,
    hb.eco_certified,
    b.check_in_date AS stay_date,
    DAYOFWEEK(b.check_in_date) AS day_of_week,
    MONTH(b.check_in_date) AS month_num,
    COUNT(b.booking_id) AS bookings_count,
    (SELECT COUNT(*) FROM rooms r WHERE r.branch_id = b.branch_id) AS total_rooms,
    ROUND(
        LEAST(100.0, (COUNT(b.booking_id) * 100.0) / NULLIF((SELECT COUNT(*) FROM rooms r WHERE r.branch_id = b.branch_id), 0)),
        2
    ) AS occupancy_pct,
    ROUND(AVG(b.total_amount_inr), 2) AS avg_booking_value_inr,
    ROUND(SUM(b.total_amount_inr), 2) AS daily_revenue_inr,
    ROUND(AVG(CASE WHEN b.eco_stay_opted THEN 1.0 ELSE 0.0 END), 2) AS eco_stay_ratio
FROM bookings b
JOIN hotel_branches hb ON b.branch_id = hb.branch_id
WHERE b.status != 'CANCELLED'
GROUP BY b.branch_id, hb.city, hb.star_rating, hb.eco_certified, b.check_in_date;

-- View 2: Branch Performance Summary
CREATE VIEW vw_branch_performance AS
SELECT
    hb.branch_id,
    hb.name AS branch_name,
    hb.city,
    hb.star_rating,
    hb.eco_certified,
    COUNT(DISTINCT r.room_id) AS total_rooms,
    COUNT(DISTINCT b.booking_id) AS total_bookings,
    COALESCE(SUM(CASE WHEN b.status != 'CANCELLED' THEN i.grand_total_inr ELSE 0 END), 0) AS total_revenue_inr,
    ROUND(COALESCE(AVG(rev.rating), 0), 2) AS avg_rating,
    COUNT(DISTINCT rev.review_id) AS review_count
FROM hotel_branches hb
LEFT JOIN rooms r ON hb.branch_id = r.branch_id
LEFT JOIN bookings b ON hb.branch_id = b.branch_id
LEFT JOIN invoices i ON b.booking_id = i.booking_id
LEFT JOIN reviews rev ON hb.branch_id = rev.branch_id
GROUP BY hb.branch_id, hb.name, hb.city, hb.star_rating, hb.eco_certified;

-- View 3: Branch Payroll vs Revenue (Societal & Fair-Wage Analytics)
CREATE VIEW vw_branch_payroll_vs_revenue AS
SELECT
    hb.branch_id,
    hb.name AS branch_name,
    hb.city,
    COUNT(DISTINCT pr.staff_id) AS paid_staff_count,
    ROUND(COALESCE(SUM(pr.net_pay_inr), 0), 2) AS total_payroll_inr,
    ROUND(COALESCE((
        SELECT SUM(i.grand_total_inr)
        FROM bookings b
        JOIN invoices i ON b.booking_id = i.booking_id
        WHERE b.branch_id = hb.branch_id AND b.status != 'CANCELLED'
    ), 0), 2) AS total_revenue_inr
FROM hotel_branches hb
LEFT JOIN payroll_records pr ON hb.branch_id = pr.branch_id
GROUP BY hb.branch_id, hb.name, hb.city;
