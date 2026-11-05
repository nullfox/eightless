import { initTRPC, TRPCError } from '@trpc/server';
import { DriverInputError } from '../driver/podDriver.ts';
import { FrankenConnectionError, FrankenTimeoutError } from '../driver/franken/connection.ts';

/** Per request: whether this caller may use protected procedures (http/auth.ts decides). */
export type TrpcContext = { authorized: boolean };

const trpc = initTRPC.context<TrpcContext>().create({
  // Stacks never leave the server; it logs them (http/app.ts).
  errorFormatter: ({ shape }) => {
    const { stack, ...data } = shape.data;
    return { ...shape, data };
  },
});

/** Driver input errors are the caller's fault; a missing Franken connection is temporary. */
const mapErrors = trpc.middleware(async ({ next }) => {
  const result = await next();
  if (result.ok) return result;
  const cause = result.error.cause;
  if (cause instanceof DriverInputError)
    throw new TRPCError({ code: 'BAD_REQUEST', message: cause.message, cause });
  if (cause instanceof FrankenConnectionError || cause instanceof FrankenTimeoutError) {
    throw new TRPCError({ code: 'SERVICE_UNAVAILABLE', message: cause.message, cause });
  }
  return result;
});

export const router = trpc.router;
export const publicProcedure = trpc.procedure.use(mapErrors);
/** Every mutation, device.rawCommand and the logs (D8). */
export const protectedProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.authorized) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'API token required' });
  return next();
});
