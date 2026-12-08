-- =============================================================
-- V7: Create Tenant DataSources and Add Organization Name
-- Enables Bring-Your-Own-Database (BYODB) and Customer Registration
-- =============================================================

-- Add organization_name to users table
ALTER TABLE users ADD COLUMN IF NOT EXISTS organization_name VARCHAR(150);

-- Table to store customer database connection configurations per tenant
CREATE TABLE IF NOT EXISTS tenant_datasources (
    id              BIGSERIAL PRIMARY KEY,
    name            VARCHAR(100) NOT NULL,
    db_type         VARCHAR(50)  NOT NULL DEFAULT 'POSTGRESQL',
    host            VARCHAR(255) NOT NULL,
    port            INT          NOT NULL DEFAULT 5432,
    database_name   VARCHAR(100) NOT NULL,
    username        VARCHAR(100) NOT NULL,
    password        VARCHAR(255),
    jdbc_url        VARCHAR(500),
    tenant_id       VARCHAR(50)  NOT NULL,
    is_default      BOOLEAN      NOT NULL DEFAULT FALSE,
    status          VARCHAR(50)  NOT NULL DEFAULT 'DISCONNECTED',
    created_at      TIMESTAMP    NOT NULL DEFAULT NOW()
);

-- Index for tenant isolation
CREATE INDEX IF NOT EXISTS idx_tenant_datasources_tenant ON tenant_datasources(tenant_id);

-- Update existing seed users with initial organization names
UPDATE users SET organization_name = 'Afghan Wireless Communication Co.' WHERE username = 'admin' AND organization_name IS NULL;
UPDATE users SET organization_name = 'Afghan Wireless Communication Co.' WHERE username = 'viewer' AND organization_name IS NULL;
UPDATE users SET organization_name = 'Roshan Telecom Afghanistan' WHERE username = 'roshan_admin' AND organization_name IS NULL;
