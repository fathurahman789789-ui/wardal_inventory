-- =========================================================
-- WARDAL INVENTORY DATABASE
-- PostgreSQL
-- Skema untuk modul:
-- Auth/Users, Categories, Suppliers, Products, Purchases,
-- Goods Receipts, Stock Issues, Stock Opnames, Stock Movements,
-- Sales, dan laporan.
--
-- Catatan:
-- 1. Jalankan pada database PostgreSQL yang masih kosong.
-- 2. ID menggunakan UUID karena seluruh API saat ini memakai UUID.
-- 3. Stok hanya diubah melalui penerimaan, pengeluaran, opname,
--    dan penyelesaian penjualan.
-- =========================================================

BEGIN;

-- gen_random_uuid() tersedia pada PostgreSQL modern.
-- Extension pgcrypto diperlukan pada beberapa versi/instalasi lama.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- =========================================================
-- 1. USERS
-- =========================================================
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL,
    email VARCHAR(255) NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(10) NOT NULL DEFAULT 'STAFF'
        CHECK (role IN ('ADMIN', 'STAFF')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    token_version INTEGER NOT NULL DEFAULT 0
        CHECK (token_version >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower
    ON users (LOWER(email));

-- Kompatibilitas untuk database lama yang sudah memiliki tabel users.
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;

-- =========================================================
-- 2. CATEGORIES
-- =========================================================
CREATE TABLE IF NOT EXISTS categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- =========================================================
-- 3. SUPPLIERS
-- =========================================================
CREATE TABLE IF NOT EXISTS suppliers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    phone VARCHAR(30),
    email VARCHAR(255),
    address TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_suppliers_name
    ON suppliers (name);

-- =========================================================
-- 4. PRODUCTS
-- =========================================================
CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sku VARCHAR(80) NOT NULL UNIQUE,
    name VARCHAR(180) NOT NULL,
    category_id UUID NOT NULL
        REFERENCES categories(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    purchase_price NUMERIC(15, 2) NOT NULL DEFAULT 0
        CHECK (purchase_price >= 0),
    selling_price NUMERIC(15, 2) NOT NULL DEFAULT 0
        CHECK (selling_price >= 0),
    stock_quantity INTEGER NOT NULL DEFAULT 0
        CHECK (stock_quantity >= 0),
    minimum_stock INTEGER NOT NULL DEFAULT 0
        CHECK (minimum_stock >= 0),
    unit VARCHAR(30) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_products_category_id
    ON products (category_id);

CREATE INDEX IF NOT EXISTS idx_products_name
    ON products (name);

CREATE INDEX IF NOT EXISTS idx_products_active_stock
    ON products (is_active, stock_quantity);

-- =========================================================
-- 5. PURCHASES (pembelian dari supplier)
-- =========================================================
CREATE TABLE IF NOT EXISTS purchases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    purchase_number VARCHAR(60) NOT NULL UNIQUE,
    supplier_id UUID NOT NULL
        REFERENCES suppliers(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    purchase_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status VARCHAR(30) NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN (
            'DRAFT',
            'ORDERED',
            'PARTIALLY_RECEIVED',
            'RECEIVED',
            'CANCELLED'
        )),
    subtotal NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    discount NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
    tax NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (tax >= 0),
    total NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (total >= 0),
    notes TEXT,
    created_by UUID NOT NULL
        REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT purchases_discount_not_exceed_subtotal
        CHECK (discount <= subtotal)
);

CREATE INDEX IF NOT EXISTS idx_purchases_supplier_id
    ON purchases (supplier_id);

CREATE INDEX IF NOT EXISTS idx_purchases_date
    ON purchases (purchase_date DESC);

CREATE INDEX IF NOT EXISTS idx_purchases_status
    ON purchases (status);

-- =========================================================
-- 6. PURCHASE ITEMS
-- =========================================================
CREATE TABLE IF NOT EXISTS purchase_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    purchase_id UUID NOT NULL
        REFERENCES purchases(id) ON UPDATE CASCADE ON DELETE CASCADE,
    product_id UUID NOT NULL
        REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_cost NUMERIC(15, 2) NOT NULL CHECK (unit_cost >= 0),
    subtotal NUMERIC(15, 2) NOT NULL CHECK (subtotal >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_purchase_item_product UNIQUE (purchase_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_purchase_items_product_id
    ON purchase_items (product_id);

-- =========================================================
-- 7. GOODS RECEIPTS (penerimaan barang dari pembelian)
-- =========================================================
CREATE TABLE IF NOT EXISTS goods_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_number VARCHAR(60) NOT NULL UNIQUE,
    purchase_id UUID NOT NULL
        REFERENCES purchases(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    received_date DATE NOT NULL DEFAULT CURRENT_DATE,
    notes TEXT,
    received_by UUID NOT NULL
        REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_goods_receipts_purchase_id
    ON goods_receipts (purchase_id);

CREATE INDEX IF NOT EXISTS idx_goods_receipts_date
    ON goods_receipts (received_date DESC);

-- =========================================================
-- 8. GOODS RECEIPT ITEMS
-- =========================================================
CREATE TABLE IF NOT EXISTS goods_receipt_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_id UUID NOT NULL
        REFERENCES goods_receipts(id) ON UPDATE CASCADE ON DELETE CASCADE,
    purchase_item_id UUID NOT NULL
        REFERENCES purchase_items(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    product_id UUID NOT NULL
        REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    quantity_received INTEGER NOT NULL CHECK (quantity_received > 0),
    unit_cost NUMERIC(15, 2) NOT NULL CHECK (unit_cost >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_receipt_purchase_item UNIQUE (receipt_id, purchase_item_id)
);

CREATE INDEX IF NOT EXISTS idx_goods_receipt_items_purchase_item
    ON goods_receipt_items (purchase_item_id);

CREATE INDEX IF NOT EXISTS idx_goods_receipt_items_product
    ON goods_receipt_items (product_id);

-- =========================================================
-- 9. STOCK ISSUES (pengeluaran stok non-penjualan)
-- =========================================================
CREATE TABLE IF NOT EXISTS stock_issues (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    issue_number VARCHAR(60) NOT NULL UNIQUE,
    issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
    purpose VARCHAR(180) NOT NULL,
    notes TEXT,
    issued_by UUID NOT NULL
        REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_stock_issues_date
    ON stock_issues (issue_date DESC);

-- =========================================================
-- 10. STOCK ISSUE ITEMS
-- =========================================================
CREATE TABLE IF NOT EXISTS stock_issue_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    issue_id UUID NOT NULL
        REFERENCES stock_issues(id) ON UPDATE CASCADE ON DELETE CASCADE,
    product_id UUID NOT NULL
        REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    stock_before INTEGER NOT NULL CHECK (stock_before >= 0),
    stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_stock_issue_product UNIQUE (issue_id, product_id),
    CONSTRAINT stock_issue_stock_math
        CHECK (stock_after = stock_before - quantity)
);

CREATE INDEX IF NOT EXISTS idx_stock_issue_items_product
    ON stock_issue_items (product_id);

-- =========================================================
-- 11. STOCK OPNAMES
-- =========================================================
CREATE TABLE IF NOT EXISTS stock_opnames (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    opname_number VARCHAR(60) NOT NULL UNIQUE,
    opname_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT', 'COMPLETED')),
    notes TEXT,
    created_by UUID NOT NULL
        REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    completed_by UUID
        REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT stock_opname_completion_consistency CHECK (
        (status = 'DRAFT' AND completed_by IS NULL AND completed_at IS NULL)
        OR
        (status = 'COMPLETED' AND completed_by IS NOT NULL AND completed_at IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_stock_opnames_date
    ON stock_opnames (opname_date DESC);

CREATE INDEX IF NOT EXISTS idx_stock_opnames_status
    ON stock_opnames (status);

-- =========================================================
-- 12. STOCK OPNAME ITEMS
-- difference dihitung otomatis: physical_stock - system_stock
-- =========================================================
CREATE TABLE IF NOT EXISTS stock_opname_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    opname_id UUID NOT NULL
        REFERENCES stock_opnames(id) ON UPDATE CASCADE ON DELETE CASCADE,
    product_id UUID NOT NULL
        REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    system_stock INTEGER NOT NULL CHECK (system_stock >= 0),
    physical_stock INTEGER NOT NULL CHECK (physical_stock >= 0),
    difference INTEGER GENERATED ALWAYS AS
        (physical_stock - system_stock) STORED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_stock_opname_product UNIQUE (opname_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_stock_opname_items_product
    ON stock_opname_items (product_id);

-- =========================================================
-- 13. SALES (penjualan kepada pelanggan)
-- =========================================================
CREATE TABLE IF NOT EXISTS sales (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_number VARCHAR(60) NOT NULL UNIQUE,
    sale_date DATE NOT NULL DEFAULT CURRENT_DATE,
    customer_name VARCHAR(150),
    customer_phone VARCHAR(30),
    subtotal NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
    discount NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
    tax NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (tax >= 0),
    total NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (total >= 0),
    status VARCHAR(20) NOT NULL DEFAULT 'DRAFT'
        CHECK (status IN ('DRAFT', 'COMPLETED', 'CANCELLED')),
    notes TEXT,
    created_by UUID NOT NULL
        REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    completed_by UUID
        REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMPTZ,
    CONSTRAINT sales_discount_not_exceed_subtotal
        CHECK (discount <= subtotal),
    CONSTRAINT sales_completion_consistency CHECK (
        (status = 'COMPLETED' AND completed_by IS NOT NULL AND completed_at IS NOT NULL)
        OR
        (status IN ('DRAFT', 'CANCELLED'))
    )
);

CREATE INDEX IF NOT EXISTS idx_sales_date
    ON sales (sale_date DESC);

CREATE INDEX IF NOT EXISTS idx_sales_status
    ON sales (status);

CREATE INDEX IF NOT EXISTS idx_sales_customer
    ON sales (customer_name);

-- =========================================================
-- 14. SALE ITEMS
-- unit_price dan unit_cost adalah snapshot saat penjualan dibuat.
-- =========================================================
CREATE TABLE IF NOT EXISTS sale_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sale_id UUID NOT NULL
        REFERENCES sales(id) ON UPDATE CASCADE ON DELETE CASCADE,
    product_id UUID NOT NULL
        REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(15, 2) NOT NULL CHECK (unit_price >= 0),
    unit_cost NUMERIC(15, 2) NOT NULL CHECK (unit_cost >= 0),
    subtotal NUMERIC(15, 2) NOT NULL CHECK (subtotal >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_sale_item_product UNIQUE (sale_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_sale_items_product_id
    ON sale_items (product_id);

-- =========================================================
-- 15. STOCK MOVEMENTS (buku besar pergerakan stok)
-- SALE adalah stok keluar karena transaksi penjualan.
-- reference_id sengaja tidak memakai FK polimorfik karena
-- dapat menunjuk ke beberapa tabel transaksi berbeda.
-- =========================================================
CREATE TABLE IF NOT EXISTS stock_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL
        REFERENCES products(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    movement_type VARCHAR(30) NOT NULL
        CHECK (movement_type IN (
            'PURCHASE_RECEIPT',
            'STOCK_ISSUE',
            'STOCK_ADJUSTMENT',
            'SALE'
        )),
    quantity_change INTEGER NOT NULL CHECK (quantity_change <> 0),
    stock_before INTEGER NOT NULL CHECK (stock_before >= 0),
    stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
    reference_type VARCHAR(40),
    reference_id UUID,
    notes TEXT,
    created_by UUID NOT NULL
        REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT stock_movement_math
        CHECK (stock_after = stock_before + quantity_change)
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_product
    ON stock_movements (product_id);

CREATE INDEX IF NOT EXISTS idx_stock_movements_created_at
    ON stock_movements (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_movements_type
    ON stock_movements (movement_type);

CREATE INDEX IF NOT EXISTS idx_stock_movements_reference
    ON stock_movements (reference_type, reference_id);

-- =========================================================
-- 16. TRIGGER updated_at
-- =========================================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_categories_updated_at ON categories;
CREATE TRIGGER trg_categories_updated_at
BEFORE UPDATE ON categories
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_suppliers_updated_at ON suppliers;
CREATE TRIGGER trg_suppliers_updated_at
BEFORE UPDATE ON suppliers
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_products_updated_at ON products;
CREATE TRIGGER trg_products_updated_at
BEFORE UPDATE ON products
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_purchases_updated_at ON purchases;
CREATE TRIGGER trg_purchases_updated_at
BEFORE UPDATE ON purchases
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_stock_opnames_updated_at ON stock_opnames;
CREATE TRIGGER trg_stock_opnames_updated_at
BEFORE UPDATE ON stock_opnames
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_sales_updated_at ON sales;
CREATE TRIGGER trg_sales_updated_at
BEFORE UPDATE ON sales
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;

-- =========================================================
-- SELESAI
-- Setelah skema dibuat, buat akun ADMIN pertama menggunakan
-- mekanisme create-admin yang menyimpan password dengan bcrypt.
-- Jangan memasukkan password plaintext ke tabel users.
-- =========================================================
