-- A database created by the legacy server's 'prisma migrate deploy' (both migrations), with rows
-- in the formats biometrics/db.py writes. Regenerate: see server/test/fixtures/README.md.
-- Edited: the sqlite3 CLI's writable_schema lines and sqlite_sequence CREATE are removed (SQLite
-- creates sqlite_sequence itself; better-sqlite3's defensive mode rejects writable_schema).
PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id"                    TEXT PRIMARY KEY NOT NULL,
    "checksum"              TEXT NOT NULL,
    "finished_at"           DATETIME,
    "migration_name"        TEXT NOT NULL,
    "logs"                  TEXT,
    "rolled_back_at"        DATETIME,
    "started_at"            DATETIME NOT NULL DEFAULT current_timestamp,
    "applied_steps_count"   INTEGER UNSIGNED NOT NULL DEFAULT 0
);
INSERT INTO _prisma_migrations VALUES('5cd2e881-b847-41ec-98ca-38132c4ed6ac','9b8d2b973c01449def71ed534478ad4fe41dfb4c2a60c36c32a263c38f4d5d04',1793856346660,'20250217173340_init',NULL,NULL,1793856346658,1);
INSERT INTO _prisma_migrations VALUES('da6ac9ea-e5ca-4fe9-baa1-fb3abf4141fb','a544b70fbe65bb4fa76af7730b527ba06b25930bf5937361eae24c62b60524a6',1793856346662,'20250523222022_movement',NULL,NULL,1793856346661,1);
CREATE TABLE IF NOT EXISTS "sleep_records" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "side" TEXT NOT NULL,
    "entered_bed_at" INTEGER NOT NULL,
    "left_bed_at" INTEGER NOT NULL,
    "sleep_period_seconds" INTEGER NOT NULL,
    "times_exited_bed" INTEGER NOT NULL,
    "present_intervals" TEXT NOT NULL,
    "not_present_intervals" TEXT NOT NULL
);
INSERT INTO sleep_records VALUES(1,'left',1762063800,1762092300,28200,1,'[[1762063800, 1762074000], [1762074300, 1762092300]]','[[1762074000, 1762074300]]');
INSERT INTO sleep_records VALUES(2,'right',1762065000,1762090200,25200,0,'[[1762065000, 1762090200]]','[]');
CREATE TABLE IF NOT EXISTS "vitals" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "side" TEXT NOT NULL,
    "timestamp" INTEGER NOT NULL,
    "heart_rate" REAL,
    "hrv" REAL,
    "breathing_rate" REAL
);
INSERT INTO vitals VALUES(1,'left',1762064100,61.0,48.0,14.0);
INSERT INTO vitals VALUES(2,'left',1762064400,59.0,0.0,0.0);
INSERT INTO vitals VALUES(3,'right',1762065300,95.0,30.0,16.0);
CREATE TABLE IF NOT EXISTS "movement" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "timestamp" INTEGER NOT NULL,
    "side" TEXT NOT NULL,
    "total_movement" INTEGER NOT NULL
);
INSERT INTO movement VALUES(1,1762064100,'left',140);
INSERT INTO movement VALUES(2,1762064220,'left',960);
DELETE FROM sqlite_sequence;
INSERT INTO sqlite_sequence VALUES('sleep_records',2);
INSERT INTO sqlite_sequence VALUES('vitals',3);
INSERT INTO sqlite_sequence VALUES('movement',2);
CREATE INDEX "sleep_records_side_entered_bed_at_idx" ON "sleep_records"("side", "entered_bed_at");
CREATE UNIQUE INDEX "sleep_records_side_entered_bed_at_key" ON "sleep_records"("side", "entered_bed_at");
CREATE INDEX "vitals_side_timestamp_idx" ON "vitals"("side", "timestamp");
CREATE UNIQUE INDEX "vitals_side_timestamp_key" ON "vitals"("side", "timestamp");
CREATE INDEX "movement_side_timestamp_idx" ON "movement"("side", "timestamp");
CREATE UNIQUE INDEX "movement_side_timestamp_key" ON "movement"("side", "timestamp");
COMMIT;
