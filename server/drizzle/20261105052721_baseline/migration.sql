-- HAND-EDITED (HANDOFF.md rule 4.2). These are the old Prisma migrations' statements, verbatim
-- except for IF NOT EXISTS, so this applies to a fresh file and to a Prisma-created database
-- alike, and a fresh file ends up with the same schema text Prisma would have written.
-- Do not regenerate. _prisma_migrations is left alone.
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
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "vitals" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "side" TEXT NOT NULL,
    "timestamp" INTEGER NOT NULL,
    "heart_rate" REAL,
    "hrv" REAL,
    "breathing_rate" REAL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sleep_records_side_entered_bed_at_idx" ON "sleep_records"("side", "entered_bed_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sleep_records_side_entered_bed_at_key" ON "sleep_records"("side", "entered_bed_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "vitals_side_timestamp_idx" ON "vitals"("side", "timestamp");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "vitals_side_timestamp_key" ON "vitals"("side", "timestamp");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "movement" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "timestamp" INTEGER NOT NULL,
    "side" TEXT NOT NULL,
    "total_movement" INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "movement_side_timestamp_idx" ON "movement"("side", "timestamp");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "movement_side_timestamp_key" ON "movement"("side", "timestamp");
