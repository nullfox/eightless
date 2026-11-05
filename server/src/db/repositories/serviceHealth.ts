import { ServiceStatusSchema, type ServiceStatus } from '@free-sleep/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../connection.ts';
import { serviceHealth } from '../schema.ts';

export type ServiceHealthEntry = {
  name: string;
  status: ServiceStatus;
  message: string;
  updatedAt: number;
};

export function setServiceHealth(db: Db, entry: ServiceHealthEntry): void {
  db.insert(serviceHealth)
    .values(entry)
    .onConflictDoUpdate({
      target: serviceHealth.name,
      set: { status: entry.status, message: entry.message, updatedAt: entry.updatedAt },
    })
    .run();
}

/** Stored statuses are validated, so an unknown value throws instead of being reported as healthy. */
export function getServiceHealth(db: Db, name: string): ServiceHealthEntry | undefined {
  const row = db.select().from(serviceHealth).where(eq(serviceHealth.name, name)).get();
  return row && { ...row, status: ServiceStatusSchema.parse(row.status) };
}
