import { z } from 'zod';

export const ServiceStatusSchema = z.enum([
  'failed',
  'healthy',
  'not_started',
  'restarting',
  'retrying',
  'started',
]);

export const StatusInfoSchema = z.object({
  name: z.string(),
  status: ServiceStatusSchema,
  description: z.string(),
  message: z.string(),
  timestamp: z.string().optional(),
});

/** Wire shape of `GET|POST /api/services` (Internal REST v1), unchanged from the old server. */
export const ServicesSchema = z.strictObject({
  biometrics: z.object({
    enabled: z.boolean(),
    jobs: z.object({
      analyzeSleepLeft: StatusInfoSchema,
      analyzeSleepRight: StatusInfoSchema,
      installation: StatusInfoSchema,
      stream: StatusInfoSchema,
      calibrateLeft: StatusInfoSchema,
      calibrateRight: StatusInfoSchema,
    }),
  }),
  sentryLogging: z.object({
    enabled: z.boolean(),
  }),
});

export type ServiceStatus = z.infer<typeof ServiceStatusSchema>;
export type StatusInfo = z.infer<typeof StatusInfoSchema>;
export type Services = z.infer<typeof ServicesSchema>;
