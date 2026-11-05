import { expect, test } from '@playwright/test';

test('the app shell loads with its four tabs', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('eightless.splashSeen', '1');
  });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main' });
  for (const label of ['Temperature', 'Schedule', 'Sleep', 'Settings']) {
    await expect(nav.getByRole('link', { name: label })).toBeVisible();
  }
  await nav.getByRole('link', { name: 'Sleep' }).click();
  await expect(page).toHaveURL(/\/sleep$/);
});

test('old paths still land on their new pages', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('eightless.splashSeen', '1');
  });
  await page.goto('/status');
  await expect(page).toHaveURL(/\/settings\/status$/);
  await page.goto('/data/logs');
  await expect(page).toHaveURL(/\/settings\/logs$/);
});
