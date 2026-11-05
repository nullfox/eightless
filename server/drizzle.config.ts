import { defineConfig } from 'drizzle-kit';

// Generates SQL migrations into server/drizzle/ (committed). The server applies them at start.
export default defineConfig({
  dialect: 'sqlite',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
