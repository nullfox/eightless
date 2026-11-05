import { expect, test } from '@playwright/test';

test('the app shell loads with its navigation', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const label of ['Control', 'Schedule', 'Data', 'Settings', 'Status']) {
    await expect(nav.getByRole('link', { name: label })).toBeVisible();
  }
  await nav.getByRole('link', { name: 'Status' }).click();
  await expect(page).toHaveURL(/\/status$/);
});
