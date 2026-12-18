-- Baseline the connect-pg-simple session table created by the API on first boot.
-- The existing local database already contains this table and index.
CREATE TABLE "http_sessions" (
    "sid" VARCHAR NOT NULL,
    "sess" JSON NOT NULL,
    "expire" TIMESTAMP(6) NOT NULL,
    CONSTRAINT "session_pkey" PRIMARY KEY ("sid")
);

CREATE INDEX "IDX_session_expire" ON "http_sessions"("expire");
