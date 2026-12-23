-- AgriLink canonical database schema
-- Target: MariaDB 10.4+ / MySQL 8.0+, InnoDB, utf8mb4
-- Business model: hyperlocal rooftop-produce marketplace with self-pickup only.
--
-- Import this file into an EMPTY database for a fresh installation. It does not
-- drop existing tables or migrate an already-installed database. For an existing
-- database, use reviewed, versioned migrations instead.

CREATE DATABASE IF NOT EXISTS agrilink_db
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE agrilink_db;

SET NAMES utf8mb4;

-- Migration bookkeeping for the application migration runner.
CREATE TABLE IF NOT EXISTS schema_migrations (
    migration_id VARCHAR(190) NOT NULL,
    checksum CHAR(64) NULL,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (migration_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Accounts. Guests are anonymous and do not have user records.
CREATE TABLE IF NOT EXISTS users (
    user_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    full_name VARCHAR(100) NOT NULL,
    username VARCHAR(50) NULL,
    email VARCHAR(150) NOT NULL,
    profile_image VARCHAR(255) NULL,
    password_hash VARCHAR(255) NOT NULL,
    phone_number VARCHAR(25) NULL,
    role ENUM('buyer', 'gardener', 'admin') NOT NULL,
    account_status ENUM('active', 'suspended', 'pending') NOT NULL DEFAULT 'active',
    email_verified_at DATETIME NULL,
    last_login_at DATETIME NULL,
    last_seen_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    UNIQUE KEY uq_users_email (email),
    UNIQUE KEY uq_users_username (username),
    KEY idx_users_role_status (role, account_status),
    KEY idx_users_created_at (created_at),
    KEY idx_users_last_seen (last_seen_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS buyer_profiles (
    buyer_profile_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    phone VARCHAR(25) NULL,
    general_area VARCHAR(150) NULL,
    profile_image VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (buyer_profile_id),
    UNIQUE KEY uq_buyer_profiles_user (user_id),
    CONSTRAINT fk_buyer_profiles_user FOREIGN KEY (user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gardener_profiles (
    gardener_profile_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    phone VARCHAR(25) NULL,
    general_area VARCHAR(150) NULL,
    rooftop_location VARCHAR(255) NULL,
    gardening_bio TEXT NULL,
    pickup_information VARCHAR(500) NULL,
    profile_image VARCHAR(255) NULL,
    latitude DECIMAL(10,7) NULL,
    longitude DECIMAL(10,7) NULL,
    location_visibility ENUM('area_only', 'approximate', 'hidden') NOT NULL DEFAULT 'area_only',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (gardener_profile_id),
    UNIQUE KEY uq_gardener_profiles_user (user_id),
    KEY idx_gardener_area (general_area),
    KEY idx_gardener_coords (latitude, longitude),
    CONSTRAINT fk_gardener_profiles_user FOREIGN KEY (user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS buyer_preferences (
    preference_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    buyer_user_id INT UNSIGNED NOT NULL,
    preferred_categories JSON NULL,
    min_price DECIMAL(10,2) NULL,
    max_price DECIMAL(10,2) NULL,
    search_radius_km DECIMAL(6,2) NULL DEFAULT 3.00,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (preference_id),
    UNIQUE KEY uq_buyer_preferences_user (buyer_user_id),
    CONSTRAINT fk_buyer_preferences_user FOREIGN KEY (buyer_user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Gardener-owned produce listings. minimum_acceptable_price is private and
-- must never be returned by public product/profile API responses.
CREATE TABLE IF NOT EXISTS products (
    product_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    gardener_user_id INT UNSIGNED NOT NULL,
    product_name VARCHAR(150) NOT NULL,
    category ENUM('vegetables', 'fruits', 'herbs', 'others') NOT NULL,
    description TEXT NULL,
    price DECIMAL(10,2) NOT NULL,
    quantity_available DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    quantity_reserved DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    quantity_sold DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    opening_stock DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    unit VARCHAR(30) NOT NULL DEFAULT 'piece',
    availability ENUM('available', 'paused', 'unavailable') NOT NULL DEFAULT 'available',
    freshness_note VARCHAR(255) NULL,
    harvest_date DATE NULL,
    expected_harvest_date DATE NULL,
    best_before_date DATE NULL,
    freshness_status VARCHAR(50) NOT NULL DEFAULT 'fresh_harvest',
    quality_grade ENUM('premium', 'grade_a', 'grade_b', 'organic_standard') NOT NULL DEFAULT 'grade_a',
    production_method ENUM('organic', 'rooftop_hydroponic', 'soil_pot', 'aquaponic', 'chemical_free') NOT NULL DEFAULT 'organic',
    min_purchase_qty DECIMAL(8,2) NOT NULL DEFAULT 1.00,
    max_purchase_qty DECIMAL(8,2) NULL,
    harvest_availability ENUM('available_now', 'available_tomorrow', 'pre_order', 'out_of_stock', 'temporarily_unavailable')
        NOT NULL DEFAULT 'available_now',
    bulk_pricing JSON NULL,
    allow_negotiation TINYINT(1) NOT NULL DEFAULT 0,
    minimum_acceptable_price DECIMAL(10,2) NULL,
    deleted_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (product_id),
    KEY idx_products_gardener (gardener_user_id, availability),
    KEY idx_products_search (category, availability, price),
    KEY idx_products_harvest_date (harvest_date, expected_harvest_date),
    CONSTRAINT chk_products_price CHECK (price > 0),
    CONSTRAINT chk_products_stock CHECK (quantity_available >= 0 AND quantity_reserved >= 0 AND quantity_sold >= 0),
    CONSTRAINT chk_products_purchase_qty CHECK (min_purchase_qty > 0 AND (max_purchase_qty IS NULL OR max_purchase_qty >= min_purchase_qty)),
    CONSTRAINT chk_products_minimum_price CHECK (minimum_acceptable_price IS NULL OR minimum_acceptable_price > 0),
    CONSTRAINT fk_products_gardener FOREIGN KEY (gardener_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS product_images (
    image_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    product_id INT UNSIGNED NOT NULL,
    image_path VARCHAR(500) NOT NULL,
    is_primary TINYINT(1) NOT NULL DEFAULT 0,
    uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (image_id),
    KEY idx_product_images_product (product_id, is_primary),
    CONSTRAINT fk_product_images_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Buyer-only saved products and followed gardeners.
CREATE TABLE IF NOT EXISTS wishlists (
    buyer_user_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (buyer_user_id, product_id),
    KEY idx_wishlists_product (product_id),
    CONSTRAINT fk_wishlists_buyer FOREIGN KEY (buyer_user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_wishlists_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS gardener_follows (
    buyer_user_id INT UNSIGNED NOT NULL,
    gardener_user_id INT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (buyer_user_id, gardener_user_id),
    KEY idx_gardener_follows_gardener (gardener_user_id),
    CONSTRAINT chk_gardener_follow_not_self CHECK (buyer_user_id <> gardener_user_id),
    CONSTRAINT fk_gardener_follows_buyer FOREIGN KEY (buyer_user_id)
        REFERENCES users(user_id) ON DELETE CASCADE,
    CONSTRAINT fk_gardener_follows_gardener FOREIGN KEY (gardener_user_id)
        REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- A single active basket per buyer.
CREATE TABLE IF NOT EXISTS carts (
    cart_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    buyer_user_id INT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (cart_id),
    UNIQUE KEY uq_carts_buyer (buyer_user_id),
    CONSTRAINT fk_carts_buyer FOREIGN KEY (buyer_user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cart_items (
    cart_item_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    cart_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    quantity DECIMAL(8,2) NOT NULL,
    unit_price DECIMAL(10,2) NULL,
    added_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (cart_item_id),
    UNIQUE KEY uq_cart_product (cart_id, product_id),
    KEY idx_cart_items_product (product_id),
    CONSTRAINT chk_cart_items_quantity CHECK (quantity > 0),
    CONSTRAINT fk_cart_items_cart FOREIGN KEY (cart_id)
        REFERENCES carts(cart_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_cart_items_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Repeating gardener availability and concrete, capacity-limited pickup slots.
CREATE TABLE IF NOT EXISTS gardener_pickup_schedules (
    schedule_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    gardener_user_id INT UNSIGNED NOT NULL,
    weekday TINYINT UNSIGNED NOT NULL,
    starts_at TIME NOT NULL,
    ends_at TIME NOT NULL,
    slot_duration_minutes SMALLINT UNSIGNED NOT NULL DEFAULT 30,
    slot_capacity SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (schedule_id),
    KEY idx_pickup_schedules_gardener (gardener_user_id, weekday, is_active),
    CONSTRAINT chk_pickup_schedule_weekday CHECK (weekday BETWEEN 0 AND 6),
    CONSTRAINT chk_pickup_schedule_times CHECK (ends_at > starts_at),
    CONSTRAINT chk_pickup_schedule_duration CHECK (slot_duration_minutes > 0 AND slot_capacity > 0),
    CONSTRAINT fk_pickup_schedules_gardener FOREIGN KEY (gardener_user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS pickup_slots (
    pickup_slot_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    gardener_user_id INT UNSIGNED NOT NULL,
    schedule_id INT UNSIGNED NULL,
    starts_at DATETIME NOT NULL,
    ends_at DATETIME NOT NULL,
    capacity SMALLINT UNSIGNED NOT NULL DEFAULT 1,
    reserved_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    status ENUM('open', 'closed', 'cancelled') NOT NULL DEFAULT 'open',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (pickup_slot_id),
    UNIQUE KEY uq_pickup_slot_time (gardener_user_id, starts_at, ends_at),
    KEY idx_pickup_slots_available (gardener_user_id, status, starts_at),
    CONSTRAINT chk_pickup_slot_times CHECK (ends_at > starts_at),
    CONSTRAINT chk_pickup_slot_capacity CHECK (capacity > 0 AND reserved_count <= capacity),
    CONSTRAINT fk_pickup_slots_gardener FOREIGN KEY (gardener_user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_pickup_slots_schedule FOREIGN KEY (schedule_id)
        REFERENCES gardener_pickup_schedules(schedule_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Structured bargaining. Minimum acceptable listing prices are never copied
-- into offers or exposed to buyers. Each accepted negotiation can create one order.
CREATE TABLE IF NOT EXISTS negotiations (
    negotiation_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    product_id INT UNSIGNED NOT NULL,
    buyer_user_id INT UNSIGNED NOT NULL,
    gardener_user_id INT UNSIGNED NOT NULL,
    requested_quantity DECIMAL(8,2) NOT NULL,
    original_unit_price DECIMAL(10,2) NOT NULL,
    current_offered_price DECIMAL(10,2) NOT NULL,
    accepted_unit_price DECIMAL(10,2) NULL,
    last_action_by ENUM('buyer', 'gardener') NOT NULL,
    status ENUM('pending', 'countered', 'accepted', 'rejected', 'expired', 'withdrawn', 'converted_to_order')
        NOT NULL DEFAULT 'pending',
    counter_rounds_used TINYINT UNSIGNED NOT NULL DEFAULT 0,
    rejection_reason VARCHAR(255) NULL,
    expires_at DATETIME NOT NULL,
    converted_order_id INT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (negotiation_id),
    UNIQUE KEY uq_negotiation_converted_order (converted_order_id),
    KEY idx_negotiations_buyer (buyer_user_id, status, created_at),
    KEY idx_negotiations_gardener (gardener_user_id, status, created_at),
    KEY idx_negotiations_product (product_id, status),
    KEY idx_negotiations_expiration (status, expires_at),
    CONSTRAINT chk_negotiation_quantity CHECK (requested_quantity > 0),
    CONSTRAINT chk_negotiation_prices CHECK (original_unit_price > 0 AND current_offered_price > 0
        AND (accepted_unit_price IS NULL OR accepted_unit_price > 0)),
    CONSTRAINT chk_negotiation_rounds CHECK (counter_rounds_used <= 3),
    CONSTRAINT fk_negotiations_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_negotiations_buyer FOREIGN KEY (buyer_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_negotiations_gardener FOREIGN KEY (gardener_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS negotiation_messages (
    message_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    negotiation_id INT UNSIGNED NOT NULL,
    sender_user_id INT UNSIGNED NOT NULL,
    offered_unit_price DECIMAL(10,2) NOT NULL,
    requested_quantity DECIMAL(8,2) NOT NULL,
    message_text VARCHAR(500) NULL,
    action_type ENUM('initial_offer', 'counter_offer', 'accepted', 'rejected', 'withdrawn', 'expired')
        NOT NULL,
    counter_round TINYINT UNSIGNED NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (message_id),
    KEY idx_negotiation_messages_thread (negotiation_id, created_at),
    CONSTRAINT chk_negotiation_message_values CHECK (offered_unit_price > 0 AND requested_quantity > 0
        AND counter_round <= 3),
    CONSTRAINT fk_negotiation_messages_offer FOREIGN KEY (negotiation_id)
        REFERENCES negotiations(negotiation_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_negotiation_messages_sender FOREIGN KEY (sender_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS coupons (
    coupon_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    coupon_code VARCHAR(50) NOT NULL,
    title VARCHAR(150) NULL,
    discount_type ENUM('percentage', 'fixed_amount') NOT NULL,
    discount_value DECIMAL(10,2) NOT NULL,
    min_purchase_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    max_discount_amount DECIMAL(10,2) NULL,
    usage_limit INT UNSIGNED NULL,
    times_used INT UNSIGNED NOT NULL DEFAULT 0,
    valid_from DATETIME NULL,
    valid_until DATETIME NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (coupon_id),
    UNIQUE KEY uq_coupons_code (coupon_code),
    KEY idx_coupons_active_dates (is_active, valid_from, valid_until),
    CONSTRAINT chk_coupon_values CHECK (discount_value > 0 AND min_purchase_amount >= 0
        AND (max_discount_amount IS NULL OR max_discount_amount >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One order belongs to one buyer and one gardener; cart checkout creates one
-- order per gardener. The delivery_type constraint deliberately permits only
-- self-pickup. Pickup OTP ciphertext is encrypted by the application; the
-- separate keyed hash is used for server-side verification.
CREATE TABLE IF NOT EXISTS orders (
    order_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    buyer_user_id INT UNSIGNED NOT NULL,
    gardener_user_id INT UNSIGNED NOT NULL,
    order_number VARCHAR(40) NOT NULL,
    subtotal DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    total_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    order_status ENUM('pending', 'accepted', 'preparing', 'preparing_harvest', 'ready_for_pickup',
        'completed', 'cancelled', 'declined', 'no_show', 'disputed', 'refunded')
        NOT NULL DEFAULT 'pending',
    delivery_type ENUM('self_pickup') NOT NULL DEFAULT 'self_pickup',
    payment_method ENUM('cash_on_pickup', 'bkash_manual', 'nagad_manual')
        NOT NULL DEFAULT 'cash_on_pickup',
    payment_status ENUM('pending', 'submitted', 'confirmed', 'failed', 'refunded')
        NOT NULL DEFAULT 'pending',
    pickup_slot_id INT UNSIGNED NULL,
    scheduled_pickup_at DATETIME NULL,
    pickup_preference VARCHAR(255) NULL,
    pickup_otp_ciphertext VARBINARY(256) NULL,
    pickup_otp_nonce VARBINARY(32) NULL,
    pickup_otp_auth_tag VARBINARY(32) NULL,
    pickup_otp_hash CHAR(64) NULL,
    pickup_otp_issued_at DATETIME NULL,
    pickup_otp_expires_at DATETIME NULL,
    pickup_otp_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    pickup_verified_at DATETIME NULL,
    order_notes TEXT NULL,
    estimated_prep_time VARCHAR(50) NULL,
    cancellation_reason VARCHAR(255) NULL,
    no_show_reported_at DATETIME NULL,
    discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    coupon_code VARCHAR(50) NULL,
    platform_commission_rate DECIMAL(5,2) NOT NULL DEFAULT 5.00,
    platform_commission_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    gardener_earnings DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    commission_calculated_at DATETIME NULL,
    completed_at DATETIME NULL,
    negotiation_id INT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (order_id),
    UNIQUE KEY uq_orders_number (order_number),
    UNIQUE KEY uq_orders_negotiation (negotiation_id),
    KEY idx_orders_buyer_created (buyer_user_id, created_at),
    KEY idx_orders_gardener_status (gardener_user_id, order_status, created_at),
    KEY idx_orders_pickup_slot (pickup_slot_id, order_status),
    KEY idx_orders_payment_status (payment_status, created_at),
    KEY idx_orders_status_created (order_status, created_at),
    KEY idx_orders_completed_at (order_status, completed_at),
    CONSTRAINT chk_orders_amounts CHECK (subtotal >= 0 AND total_amount >= 0 AND discount_amount >= 0
        AND platform_commission_amount >= 0 AND gardener_earnings >= 0),
    CONSTRAINT chk_orders_commission_rate CHECK (platform_commission_rate BETWEEN 0 AND 100),
    CONSTRAINT chk_pickup_otp_attempts CHECK (pickup_otp_attempts <= 5),
    CONSTRAINT fk_orders_buyer FOREIGN KEY (buyer_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_orders_gardener FOREIGN KEY (gardener_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_orders_pickup_slot FOREIGN KEY (pickup_slot_id)
        REFERENCES pickup_slots(pickup_slot_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_orders_coupon FOREIGN KEY (coupon_code)
        REFERENCES coupons(coupon_code) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_orders_negotiation FOREIGN KEY (negotiation_id)
        REFERENCES negotiations(negotiation_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE negotiations
    ADD CONSTRAINT fk_negotiations_converted_order FOREIGN KEY (converted_order_id)
        REFERENCES orders(order_id) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS order_items (
    order_item_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NULL,
    product_name_snapshot VARCHAR(150) NOT NULL,
    unit_price_snapshot DECIMAL(10,2) NOT NULL,
    quantity DECIMAL(8,2) NOT NULL,
    line_total DECIMAL(10,2) NOT NULL,
    negotiation_id INT UNSIGNED NULL,
    unit_snapshot VARCHAR(30) NOT NULL DEFAULT 'piece',
    harvest_date_snapshot DATE NULL,
    PRIMARY KEY (order_item_id),
    UNIQUE KEY uq_order_item_negotiation (negotiation_id),
    KEY idx_order_items_order (order_id),
    KEY idx_order_items_product (product_id),
    CONSTRAINT chk_order_items_quantity CHECK (quantity > 0),
    CONSTRAINT chk_order_items_amounts CHECK (unit_price_snapshot >= 0 AND line_total >= 0),
    CONSTRAINT fk_order_items_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_order_items_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_order_items_negotiation FOREIGN KEY (negotiation_id)
        REFERENCES negotiations(negotiation_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS order_status_history (
    history_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id INT UNSIGNED NOT NULL,
    changed_by_user_id INT UNSIGNED NULL,
    old_status VARCHAR(32) NULL,
    new_status VARCHAR(32) NOT NULL,
    note VARCHAR(500) NULL,
    changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (history_id),
    KEY idx_order_history_order_time (order_id, changed_at),
    CONSTRAINT fk_order_history_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_order_history_user FOREIGN KEY (changed_by_user_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Inventory ledger: application transactions must lock product rows and update
-- these balances together with each movement.
CREATE TABLE IF NOT EXISTS inventory_logs (
    log_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    product_id INT UNSIGNED NOT NULL,
    gardener_user_id INT UNSIGNED NOT NULL,
    changed_by_user_id INT UNSIGNED NULL,
    reference_order_id INT UNSIGNED NULL,
    quantity_before DECIMAL(10,2) NOT NULL,
    quantity_after DECIMAL(10,2) NOT NULL,
    quantity_delta DECIMAL(10,2) NOT NULL,
    reserved_before DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    reserved_after DECIMAL(10,2) NOT NULL DEFAULT 0.00,
    change_type ENUM('opening_stock', 'stock_in', 'stock_out', 'reserved', 'sold', 'restored', 'adjustment')
        NOT NULL,
    reason VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (log_id),
    KEY idx_inventory_product_time (product_id, created_at),
    KEY idx_inventory_gardener_time (gardener_user_id, created_at),
    KEY idx_inventory_order (reference_order_id),
    CONSTRAINT chk_inventory_quantities CHECK (quantity_before >= 0 AND quantity_after >= 0
        AND reserved_before >= 0 AND reserved_after >= 0),
    CONSTRAINT fk_inventory_logs_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_inventory_logs_gardener FOREIGN KEY (gardener_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_inventory_logs_actor FOREIGN KEY (changed_by_user_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_inventory_logs_order FOREIGN KEY (reference_order_id)
        REFERENCES orders(order_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS coupon_redemptions (
    redemption_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    coupon_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    order_id INT UNSIGNED NOT NULL,
    discount_applied DECIMAL(10,2) NOT NULL,
    redeemed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (redemption_id),
    UNIQUE KEY uq_coupon_redemption_user (coupon_id, user_id),
    UNIQUE KEY uq_coupon_redemption_order (order_id),
    KEY idx_coupon_redemptions_user (user_id),
    CONSTRAINT chk_coupon_redemption_discount CHECK (discount_applied >= 0),
    CONSTRAINT fk_coupon_redemptions_coupon FOREIGN KEY (coupon_id)
        REFERENCES coupons(coupon_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_coupon_redemptions_user FOREIGN KEY (user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_coupon_redemptions_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Manual payment confirmation only: no online gateway or delivery payment.
CREATE TABLE IF NOT EXISTS payments (
    payment_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id INT UNSIGNED NOT NULL,
    buyer_user_id INT UNSIGNED NOT NULL,
    gardener_user_id INT UNSIGNED NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    payment_method ENUM('cash_on_pickup', 'bkash_manual', 'nagad_manual')
        NOT NULL DEFAULT 'cash_on_pickup',
    payment_status ENUM('pending', 'submitted', 'confirmed', 'rejected', 'refunded')
        NOT NULL DEFAULT 'pending',
    transaction_id VARCHAR(100) NULL,
    provider_reference VARCHAR(100) NULL,
    notes VARCHAR(500) NULL,
    confirmed_by_user_id INT UNSIGNED NULL,
    verified_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (payment_id),
    KEY idx_payments_order_created (order_id, created_at),
    KEY idx_payments_buyer_status (buyer_user_id, payment_status),
    KEY idx_payments_gardener_status (gardener_user_id, payment_status),
    KEY idx_payments_transaction (transaction_id),
    CONSTRAINT chk_payments_amount CHECK (amount > 0),
    CONSTRAINT fk_payments_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_payments_buyer FOREIGN KEY (buyer_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_payments_gardener FOREIGN KEY (gardener_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_payments_confirmer FOREIGN KEY (confirmed_by_user_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS payment_history (
    payment_history_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    payment_id INT UNSIGNED NOT NULL,
    changed_by_user_id INT UNSIGNED NULL,
    old_status VARCHAR(24) NULL,
    new_status VARCHAR(24) NOT NULL,
    transaction_id VARCHAR(100) NULL,
    note VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (payment_history_id),
    KEY idx_payment_history_payment_time (payment_id, created_at),
    CONSTRAINT fk_payment_history_payment FOREIGN KEY (payment_id)
        REFERENCES payments(payment_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_payment_history_user FOREIGN KEY (changed_by_user_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Gardeners report manual platform commission settlements. Admin verification
-- is recorded separately from buyer order payments.
CREATE TABLE IF NOT EXISTS commission_settlements (
    settlement_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    gardener_user_id INT UNSIGNED NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    payment_method ENUM('bkash', 'nagad', 'cash') NOT NULL,
    transaction_reference VARCHAR(100) NOT NULL,
    notes VARCHAR(500) NULL,
    settlement_status ENUM('submitted', 'confirmed', 'rejected') NOT NULL DEFAULT 'submitted',
    submitted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    verified_at DATETIME NULL,
    verified_by_user_id INT UNSIGNED NULL,
    rejection_reason VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (settlement_id),
    UNIQUE KEY uq_commission_settlement_reference (payment_method, transaction_reference),
    KEY idx_commission_settlements_gardener_date (gardener_user_id, submitted_at),
    KEY idx_commission_settlements_status_date (settlement_status, submitted_at),
    CONSTRAINT chk_commission_settlement_amount CHECK (amount > 0),
    CONSTRAINT fk_commission_settlements_gardener FOREIGN KEY (gardener_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_commission_settlements_verifier FOREIGN KEY (verified_by_user_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS commission_settlement_history (
    history_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    settlement_id INT UNSIGNED NOT NULL,
    changed_by_user_id INT UNSIGNED NULL,
    old_status VARCHAR(24) NULL,
    new_status VARCHAR(24) NOT NULL,
    note VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (history_id),
    KEY idx_commission_settlement_history (settlement_id, created_at),
    CONSTRAINT fk_commission_settlement_history_settlement FOREIGN KEY (settlement_id)
        REFERENCES commission_settlements(settlement_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_commission_settlement_history_user FOREIGN KEY (changed_by_user_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS operating_expenses (
    expense_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    category ENUM('hosting', 'maintenance', 'marketing', 'sms', 'other') NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    description VARCHAR(500) NOT NULL,
    expense_date DATE NOT NULL,
    recorded_by_user_id INT UNSIGNED NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (expense_id),
    KEY idx_operating_expenses_date_category (expense_date, category),
    CONSTRAINT chk_operating_expenses_amount CHECK (amount > 0),
    CONSTRAINT fk_operating_expenses_recorder FOREIGN KEY (recorded_by_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS disputes (
    dispute_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id INT UNSIGNED NOT NULL,
    raised_by_user_id INT UNSIGNED NOT NULL,
    reason VARCHAR(100) NOT NULL,
    details TEXT NOT NULL,
    evidence_image VARCHAR(500) NULL,
    status ENUM('opened', 'under_review', 'more_info_needed', 'resolved', 'rejected', 'closed')
        NOT NULL DEFAULT 'opened',
    admin_notes TEXT NULL,
    resolved_by_admin_id INT UNSIGNED NULL,
    resolved_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (dispute_id),
    KEY idx_disputes_order (order_id),
    KEY idx_disputes_status_created (status, created_at),
    CONSTRAINT fk_disputes_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_disputes_reporter FOREIGN KEY (raised_by_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_disputes_admin FOREIGN KEY (resolved_by_admin_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reports (
    report_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    reporter_user_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NULL,
    reported_user_id INT UNSIGNED NULL,
    reason VARCHAR(100) NOT NULL,
    description TEXT NULL,
    report_status ENUM('pending', 'reviewed', 'resolved', 'dismissed') NOT NULL DEFAULT 'pending',
    reviewed_by_admin_id INT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    reviewed_at DATETIME NULL,
    PRIMARY KEY (report_id),
    KEY idx_reports_status_created (report_status, created_at),
    CONSTRAINT fk_reports_reporter FOREIGN KEY (reporter_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reports_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_reports_reported_user FOREIGN KEY (reported_user_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_reports_admin FOREIGN KEY (reviewed_by_admin_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One review per participant per completed order. Both buyer-to-gardener and
-- gardener-to-buyer reviews share this table; order participants are verified
-- by the application inside a transaction before inserting.
CREATE TABLE IF NOT EXISTS reviews (
    review_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    order_id INT UNSIGNED NOT NULL,
    buyer_user_id INT UNSIGNED NOT NULL,
    gardener_user_id INT UNSIGNED NOT NULL,
    reviewer_user_id INT UNSIGNED NOT NULL,
    reviewee_user_id INT UNSIGNED NOT NULL,
    reviewer_role ENUM('buyer', 'gardener') NOT NULL,
    reviewee_role ENUM('buyer', 'gardener') NOT NULL,
    product_id INT UNSIGNED NULL,
    rating TINYINT UNSIGNED NOT NULL,
    review_text TEXT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (review_id),
    UNIQUE KEY uq_reviews_order_reviewer (order_id, reviewer_user_id),
    KEY idx_reviews_reviewee (reviewee_user_id, created_at),
    KEY idx_reviews_gardener (gardener_user_id, created_at),
    KEY idx_reviews_product (product_id, created_at),
    CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT chk_reviews_roles CHECK (reviewer_role <> reviewee_role),
    CONSTRAINT fk_reviews_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reviews_buyer FOREIGN KEY (buyer_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reviews_gardener FOREIGN KEY (gardener_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reviews_reviewer FOREIGN KEY (reviewer_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reviews_reviewee FOREIGN KEY (reviewee_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reviews_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS review_replies (
    reply_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    review_id INT UNSIGNED NOT NULL,
    gardener_user_id INT UNSIGNED NOT NULL,
    reply_text TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (reply_id),
    UNIQUE KEY uq_review_reply (review_id),
    CONSTRAINT fk_review_replies_review FOREIGN KEY (review_id)
        REFERENCES reviews(review_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_review_replies_gardener FOREIGN KEY (gardener_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS review_moderation (
    moderation_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    review_id INT UNSIGNED NOT NULL,
    moderator_user_id INT UNSIGNED NOT NULL,
    status ENUM('visible', 'hidden') NOT NULL DEFAULT 'visible',
    reason VARCHAR(1000) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (moderation_id),
    UNIQUE KEY uq_review_moderation_review (review_id),
    KEY idx_review_moderation_status_time (status, updated_at),
    CONSTRAINT fk_review_moderation_review FOREIGN KEY (review_id)
        REFERENCES reviews(review_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_review_moderation_admin FOREIGN KEY (moderator_user_id)
        REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS messages (
    message_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    sender_id INT UNSIGNED NOT NULL,
    receiver_id INT UNSIGNED NOT NULL,
    order_id INT UNSIGNED NULL,
    product_id INT UNSIGNED NULL,
    message_text TEXT NOT NULL,
    attachment_path VARCHAR(255) NULL,
    attachment_type ENUM('image') NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    edited_at DATETIME NULL,
    deleted_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (message_id),
    KEY idx_messages_receiver_read (receiver_id, is_read, created_at),
    KEY idx_messages_conversation (sender_id, receiver_id, created_at),
    KEY idx_messages_order (order_id, created_at),
    UNIQUE KEY uq_messages_attachment_path (attachment_path),
    CONSTRAINT chk_messages_not_self CHECK (sender_id <> receiver_id),
    CONSTRAINT fk_messages_sender FOREIGN KEY (sender_id)
        REFERENCES users(user_id) ON DELETE CASCADE,
    CONSTRAINT fk_messages_receiver FOREIGN KEY (receiver_id)
        REFERENCES users(user_id) ON DELETE CASCADE,
    CONSTRAINT fk_messages_order FOREIGN KEY (order_id)
        REFERENCES orders(order_id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_messages_product FOREIGN KEY (product_id)
        REFERENCES products(product_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
    notification_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    title VARCHAR(150) NOT NULL,
    message TEXT NOT NULL,
    notification_type VARCHAR(50) NOT NULL,
    related_order_id INT UNSIGNED NULL,
    related_product_id INT UNSIGNED NULL,
    related_negotiation_id INT UNSIGNED NULL,
    related_auction_id INT UNSIGNED NULL,
    is_read TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (notification_id),
    KEY idx_notifications_user_read_time (user_id, is_read, created_at),
    KEY idx_notifications_order (related_order_id),
    KEY idx_notifications_negotiation (related_negotiation_id),
    KEY idx_notifications_auction (related_auction_id),
    UNIQUE KEY uq_notifications_product_user (user_id, notification_type, related_product_id),
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_notifications_order FOREIGN KEY (related_order_id)
        REFERENCES orders(order_id) ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT fk_notifications_product FOREIGN KEY (related_product_id)
        REFERENCES products(product_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Store only one-way hashes of password reset tokens. Raw tokens are never
-- database fields and must never be returned in production API responses.
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    reset_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    used_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (reset_id),
    UNIQUE KEY uq_password_reset_token_hash (token_hash),
    KEY idx_password_reset_user_expiry (user_id, expires_at),
    CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One verification request per user and verification type. Public badges are
-- derived only from approved requests.
CREATE TABLE IF NOT EXISTS user_verifications (
    verification_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id INT UNSIGNED NOT NULL,
    verification_type ENUM('phone', 'nid', 'rooftop_visit', 'trade_license') NOT NULL,
    status ENUM('pending', 'verified', 'rejected') NOT NULL DEFAULT 'pending',
    document_path VARCHAR(500) NULL,
    notes TEXT NULL,
    reviewed_by_admin_id INT UNSIGNED NULL,
    reviewed_at DATETIME NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (verification_id),
    UNIQUE KEY uq_user_verification_type (user_id, verification_type),
    KEY idx_verifications_status_created (status, created_at),
    CONSTRAINT fk_user_verifications_user FOREIGN KEY (user_id)
        REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_user_verifications_admin FOREIGN KEY (reviewed_by_admin_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS activity_logs (
    activity_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    actor_user_id INT UNSIGNED NULL,
    action VARCHAR(100) NOT NULL,
    entity_type VARCHAR(60) NULL,
    entity_id BIGINT UNSIGNED NULL,
    details JSON NULL,
    ip_address VARBINARY(16) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (activity_id),
    KEY idx_activity_actor_time (actor_user_id, created_at),
    KEY idx_activity_action_time (action, created_at),
    KEY idx_activity_entity (entity_type, entity_id, created_at),
    CONSTRAINT fk_activity_logs_actor FOREIGN KEY (actor_user_id)
        REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS platform_settings (
    setting_key VARCHAR(80) NOT NULL,
    setting_value VARCHAR(500) NOT NULL,
    description VARCHAR(255) NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (setting_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO platform_settings (setting_key, setting_value, description) VALUES
    ('platform_commission_rate', '5.00', 'Platform commission percentage on completed self-pickup orders'),
    ('max_negotiation_rounds', '3', 'Maximum buyer/gardener counter-offer rounds'),
    ('offer_expiration_hours', '24', 'Hours before an unanswered offer expires'),
    ('low_stock_threshold', '3', 'Available stock below which a gardener receives a low-stock alert'),
    ('pickup_otp_max_attempts', '5', 'Maximum incorrect pickup OTP attempts'),
    ('pickup_otp_expiration_minutes', '30', 'Minutes before a pickup OTP expires')
ON DUPLICATE KEY UPDATE
    setting_value = VALUES(setting_value),
    description = VALUES(description);

CREATE TABLE IF NOT EXISTS chatbot_faqs (
    faq_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    question VARCHAR(255) NOT NULL,
    answer TEXT NOT NULL,
    keywords VARCHAR(500) NULL,
    category VARCHAR(80) NULL,
    audience ENUM('public', 'buyer', 'gardener') NOT NULL DEFAULT 'public',
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (faq_id),
    UNIQUE KEY uq_chatbot_faq_question (question),
    KEY idx_chatbot_faqs_active_audience (is_active, audience, category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO chatbot_faqs (question, answer, keywords, category, audience) VALUES
    ('How does AgriLink work?', 'AgriLink connects urban rooftop and balcony gardeners with nearby buyers for direct, self-pickup produce sales.', 'how,work,agrilink,about,overview', 'general', 'public'),
    ('How do I pick up my order?', 'Choose an available pickup time when ordering. When your order is ready, show the pickup code in your account to the gardener.', 'pickup,collect,order,otp,time', 'order', 'buyer'),
    ('How can I sell my harvest?', 'Register as a gardener, create a produce listing with its price, available stock and harvest details, then manage orders and pickup from your dashboard.', 'sell,gardener,listing,harvest,stock', 'gardener', 'gardener'),
    ('Is my home address public?', 'No. Buyers see your general area and the pickup information you choose to share. Private residential coordinates must not be exposed in public listings.', 'privacy,address,security,safe,location', 'privacy', 'public')
ON DUPLICATE KEY UPDATE
    answer = VALUES(answer),
    keywords = VALUES(keywords),
    category = VALUES(category),
    audience = VALUES(audience);

-- Buyer-led reverse bidding. Sellers compete without admin approval; the
-- winning bid is converted into the existing negotiations checkout flow.
CREATE TABLE IF NOT EXISTS reverse_auctions (
    auction_id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    buyer_user_id INT UNSIGNED NOT NULL,
    target_price DECIMAL(10,2) NOT NULL,
    requested_quantity DECIMAL(8,2) NOT NULL,
    duration_minutes SMALLINT UNSIGNED NOT NULL,
    starts_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ends_at DATETIME NOT NULL,
    status ENUM('active','won','expired','cancelled','converted') NOT NULL DEFAULT 'active',
    winner_bid_id BIGINT UNSIGNED NULL,
    converted_negotiation_id INT UNSIGNED NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (auction_id),
    KEY idx_reverse_auctions_buyer (buyer_user_id, status, created_at),
    KEY idx_reverse_auctions_expiration (status, ends_at),
    CONSTRAINT fk_reverse_auction_buyer FOREIGN KEY (buyer_user_id) REFERENCES users(user_id) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reverse_auction_sellers (
    auction_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    gardener_user_id INT UNSIGNED NOT NULL,
    listing_price DECIMAL(10,2) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (auction_id, product_id),
    KEY idx_reverse_sellers_gardener (gardener_user_id, auction_id),
    CONSTRAINT fk_reverse_sellers_auction FOREIGN KEY (auction_id) REFERENCES reverse_auctions(auction_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_reverse_sellers_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reverse_sellers_gardener FOREIGN KEY (gardener_user_id) REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reverse_auction_bids (
    bid_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    auction_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    gardener_user_id INT UNSIGNED NOT NULL,
    bid_price DECIMAL(10,2) NOT NULL,
    requested_quantity DECIMAL(8,2) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (bid_id),
    KEY idx_reverse_bids_auction (auction_id, bid_price, created_at),
    KEY idx_reverse_bids_gardener (gardener_user_id, created_at),
    CONSTRAINT fk_reverse_bids_auction FOREIGN KEY (auction_id) REFERENCES reverse_auctions(auction_id) ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT fk_reverse_bids_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT fk_reverse_bids_gardener FOREIGN KEY (gardener_user_id) REFERENCES users(user_id) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
