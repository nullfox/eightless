import { expect, test } from '@playwright/test';

test('the app loads and reaches the server over tRPC', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'eightless' })).toBeVisible();
  await expect(page.getByText(/^Server \d+\.\d+\.\d+ \(.+\)$/)).toBeVisible();
});
