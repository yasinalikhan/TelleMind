-- =============================================================
-- V9: Create Analytics Views Table (Saved & Draft Views)
-- Stores user-created analytical views (for future use or draft)
-- along with the underlying query, engine, and visual config.
-- =============================================================

CREATE TABLE IF NOT EXISTS analytics_views (
    id              BIGSERIAL PRIMARY KEY,
    name            VARCHAR(150) NOT NULL,
    description     TEXT,
    query_text      TEXT NOT NULL,
    query_type      VARCHAR(30)  NOT NULL DEFAULT 'SQL',
    source_type     VARCHAR(30)  NOT NULL DEFAULT 'AI_COPILOT',
    connection_id   BIGINT,
    connection_name VARCHAR(150),
    database_name   VARCHAR(150),
    engine_type     VARCHAR(50),
    chart_type      VARCHAR(50),
    widget_config   TEXT,
    status          VARCHAR(20)  NOT NULL DEFAULT 'DRAFT',
    tenant_id       VARCHAR(50)  NOT NULL,
    created_by      VARCHAR(100),
    created_at      TIMESTAMP    NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP    NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analytics_views_tenant ON analytics_views(tenant_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_analytics_views_status ON analytics_views(tenant_id, status);
