-- =============================================================
-- V8: DataHub Multi-Database Query Explorer Schema Extensions
-- Adds multi-engine connection metadata, query history, and
-- folder/sharing support for saved queries.
-- =============================================================

-- 1. Extend tenant_datasources for multi-engine & read-only/SSL config
ALTER TABLE tenant_datasources ADD COLUMN IF NOT EXISTS read_only BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE tenant_datasources ADD COLUMN IF NOT EXISTS ssl_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE tenant_datasources ADD COLUMN IF NOT EXISTS extra_params TEXT;
ALTER TABLE tenant_datasources ADD COLUMN IF NOT EXISTS engine_version VARCHAR(150);
ALTER TABLE tenant_datasources ADD COLUMN IF NOT EXISTS last_tested_at TIMESTAMP;
ALTER TABLE tenant_datasources ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP NOT NULL DEFAULT NOW();

-- 2. Extend saved_queries for folders, connection binding, and sharing
ALTER TABLE saved_queries ADD COLUMN IF NOT EXISTS folder VARCHAR(100) DEFAULT 'Default';
ALTER TABLE saved_queries ADD COLUMN IF NOT EXISTS connection_id BIGINT;
ALTER TABLE saved_queries ADD COLUMN IF NOT EXISTS database_name VARCHAR(150);
ALTER TABLE saved_queries ADD COLUMN IF NOT EXISTS engine_type VARCHAR(50);
ALTER TABLE saved_queries ADD COLUMN IF NOT EXISTS created_by VARCHAR(100);
ALTER TABLE saved_queries ADD COLUMN IF NOT EXISTS shared BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE saved_queries ADD COLUMN IF NOT EXISTS shared_with TEXT;

-- 3. Create query_history table
CREATE TABLE IF NOT EXISTS query_history (
    id              BIGSERIAL PRIMARY KEY,
    tenant_id       VARCHAR(50)  NOT NULL,
    username        VARCHAR(100) NOT NULL DEFAULT 'anonymous',
    connection_id   BIGINT,
    connection_name VARCHAR(150),
    engine_type     VARCHAR(50)  NOT NULL,
    database_name   VARCHAR(150),
    query_text      TEXT         NOT NULL,
    status          VARCHAR(20)  NOT NULL DEFAULT 'SUCCESS',
    duration_ms     BIGINT       NOT NULL DEFAULT 0,
    row_count       INT          NOT NULL DEFAULT 0,
    error_message   TEXT,
    executed_at     TIMESTAMP    NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_query_history_tenant_exec ON query_history(tenant_id, executed_at DESC);
CREATE INDEX IF NOT EXISTS idx_query_history_conn ON query_history(connection_id);
