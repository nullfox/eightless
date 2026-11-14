// The main flows on a phone viewport against npm run dev (FakeDriver, fresh database).
import { networkInterfaces } from 'node:os';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { SERVER_PORT } from './ports.ts';

const PAGES = [
  ['/', 'Temperature'],
  ['/schedules', 'Schedule'],
  ['/sleep', 'Sleep'],
  ['/settings', 'Settings'],
  ['/settings/status', 'Status'],
  ['/settings/logs', 'Logs'],
] as const;

// Every test is a fresh browser session, so the launch splash would cover the page; it has its
// own test below.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('eightless.splashSeen', '1');
  });
});

async function expectNoSeriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const serious = results.violations.filter(
    (violation) => violation.impact === 'serious' || violation.impact === 'critical',
  );
  expect(
    serious.map(
      (violation) =>
        `${violation.id}: ${violation.nodes.map((node) => node.target.join(' ')).join(', ')}`,
    ),
  ).toEqual([]);
}

test('set the temperature with the ruler and buttons and see it after a reload', async ({
  page,
}) => {
  await page.goto('/');
  // The fake Pod starts with both sides off; the ruler and +/- buttons work once the side is on.
  await page.getByRole('button', { name: 'Turn on' }).click();
  const ruler = page.getByRole('slider', { name: 'Target temperature' });
  await expect(ruler).toHaveAttribute('aria-disabled', 'false');
  const before = Number(await ruler.getAttribute('aria-valuenow'));
  // Each control updates at once; wait for the Pod's answer before going on.
  const saved = () =>
    page.waitForResponse(
      (response) =>
        response.url().includes('device.setSide') &&
        response.request().postData()?.includes('targetTemperatureF') === true,
    );
  const keySaved = saved();
  await ruler.press('ArrowRight');
  await expect(ruler).toHaveAttribute('aria-valuenow', String(before + 1));
  await keySaved;
  const tapSaved = saved();
  await page.getByRole('button', { name: 'Increase temperature' }).click();
  await expect(ruler).toHaveAttribute('aria-valuenow', String(before + 2));
  await tapSaved;
  await page.reload();
  await expect(page.getByRole('slider', { name: 'Target temperature' })).toHaveAttribute(
    'aria-valuenow',
    String(before + 2),
  );
});

test('power toggles', async ({ page }) => {
  await page.goto('/');
  // Works from whatever state the previous test left the side in.
  const power = page.getByRole('button', { name: /^Turn (on|off)$/ });
  const before = (await power.textContent())?.trim() ?? '';
  const after = before === 'Turn on' ? 'Turn off' : 'Turn on';
  await power.click();
  await expect(page.getByRole('button', { name: after })).toBeVisible();
  await page.getByRole('button', { name: after }).click();
  await expect(page.getByRole('button', { name: before })).toBeVisible();
});

test('edit and save a schedule, then reload', async ({ page }) => {
  await page.goto('/schedules');
  const powerSchedule = page.getByRole('switch', { name: 'Power schedule' });
  await expect(powerSchedule).toBeVisible();
  const wasOn = (await powerSchedule.getAttribute('aria-checked')) === 'true';
  await powerSchedule.click();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Save' })).toBeHidden();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Power schedule' })).toHaveAttribute(
    'aria-checked',
    String(!wasOn),
  );
});

test('away mode is saved', async ({ page }) => {
  await page.goto('/settings');
  const away = page.getByRole('switch', { name: 'Away mode' }).first();
  await away.click();
  await expect(away).toHaveAttribute('aria-checked', 'true');
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Away mode' }).first()).toHaveAttribute(
    'aria-checked',
    'true',
  );
  // Leave it off for the other tests (the power button hides in away mode).
  const reset = page.getByRole('switch', { name: 'Away mode' }).first();
  await reset.click();
  await expect(reset).toHaveAttribute('aria-checked', 'false');
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Away mode' }).first()).toHaveAttribute(
    'aria-checked',
    'false',
  );
});

test('Install biometrics finishes against the fake Pod, then biometrics can be turned on', async ({
  page,
}) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Install biometrics' }).click();
  await expect(page.getByText('Installing…')).toBeVisible();
  // The local server reports success after about 3 s (the Pod's script reports its own).
  const biometrics = page.getByRole('switch', { name: 'Biometrics' });
  await expect(biometrics).toBeEnabled({ timeout: 15_000 });
  await biometrics.click();
  await expect(biometrics).toHaveAttribute('aria-checked', 'true');
  await biometrics.click();
  await expect(biometrics).toHaveAttribute('aria-checked', 'false');
});

test('Autopilot: turn it on in Settings and see it on the Temperature page', async ({ page }) => {
  await page.goto('/settings');
  const left = page.getByRole('radiogroup', { name: 'Left side' });
  await left.getByRole('radio', { name: 'Active' }).click();
  await expect(left.getByRole('radio', { name: 'Active' })).toHaveAttribute('aria-checked', 'true');
  // With Autopilot on, its profile, limit slider and rule switches are on the page too.
  await expect(page.getByRole('slider', { name: /Largest change/ })).toBeVisible();
  await expectNoSeriousViolations(page);
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Temperature' })
    .click();
  // The badge says who controls the side; which words depend on what earlier tests left the Pod doing.
  const pause = page.getByRole('button', { name: 'Pause tonight' });
  await expect(pause).toBeVisible();
  await expect(pause.locator('xpath=..')).toContainText(/Autopilot|Schedule|control|Alarm/);
  await page.goto('/settings');
  const reset = page.getByRole('radiogroup', { name: 'Left side' });
  await reset.getByRole('radio', { name: 'Off' }).click();
  await expect(reset.getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
});

// One theme (dark), as the redesign has.
for (const [path, name] of PAGES) {
  test(`${name} page has no serious accessibility violations`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectNoSeriousViolations(page);
  });
}

// The longest side names allowed (20 characters) must not widen any page past the phone screen.
test('no page scrolls sideways on a phone, even with the longest side names @layout', async ({
  page,
  request,
}) => {
  const longest = { left: 'Bartholomew-Ignatius', right: 'Maximiliana Ottoline' };
  const update = (left: string, right: string) =>
    request.post('/trpc/settings.update', {
      data: { left: { name: left }, right: { name: right } },
    });
  expect((await update(longest.left, longest.right)).ok()).toBe(true);
  // Both sides on at three-digit targets: the longest status lines ("100° warming").
  const power = (isOn: boolean) =>
    Promise.all(
      (['left', 'right'] as const).map((side) =>
        request.post('/trpc/device.setSide', {
          data: { side, isOn, targetTemperatureF: 105 },
        }),
      ),
    );
  await power(true);
  // 360 px: the narrowest phones still common.
  await page.setViewportSize({ width: 360, height: 780 });
  try {
    const overflowByPage: Record<string, number> = {};
    for (const [path] of PAGES) {
      await page.goto(path);
      await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
      await page.waitForLoadState('networkidle');
      overflowByPage[path] = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (path === '/') {
        await expect(page.getByText('105° warming').first()).toBeVisible();
        // The power button stays on screen at the top right.
        const power = await page.getByRole('button', { name: /^Turn (on|off)$/ }).boundingBox();
        expect(power && power.x + power.width).toBeLessThanOrEqual(360);
      }
    }
    expect(overflowByPage).toEqual(Object.fromEntries(PAGES.map(([path]) => [path, 0])));
  } finally {
    await update('Left', 'Right');
    await power(false);
  }
});

// iOS Safari zooms into any text field under 16 px when it gets focus, and stays zoomed.
test('every text field is at least 16 px, so iOS does not zoom into it @layout', async ({
  page,
}) => {
  const smallByPage: Record<string, string[]> = {};
  for (const [path] of PAGES) {
    await page.goto(path);
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await page.waitForLoadState('networkidle');
    smallByPage[path] = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          'input:not([type=range]):not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea',
        ),
      ]
        .filter((field) => parseFloat(getComputedStyle(field).fontSize) < 16)
        .map((field) => field.getAttribute('aria-label') ?? field.id),
    );
  }
  expect(smallByPage).toEqual(Object.fromEntries(PAGES.map(([path]) => [path, []])));
});

test('the launch splash shows once per session and a tap skips it', async ({ page }) => {
  // Undo the beforeEach for the first load only.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('e2e.splashTest') === null) {
      sessionStorage.setItem('e2e.splashTest', '1');
      sessionStorage.removeItem('eightless.splashSeen');
    }
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Skip intro' }).click();
  await expect(page.getByRole('button', { name: 'Skip intro' })).toBeHidden();
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Skip intro' })).toBeHidden();
});

// Behind the dev proxy every request reaches the server from loopback, which is always allowed,
// so the token prompt is tested against the server directly on a LAN address (built app).
const lanAddress = Object.values(networkInterfaces())
  .flat()
  .find((entry) => entry?.family === 'IPv4' && !entry.internal)?.address;

test('a write without the API token opens the token prompt', async ({ page, request }) => {
  test.skip(lanAddress === undefined, 'needs a non-loopback address');
  const token = 'e2e-token-long-enough';
  // Loopback from the test runner: allowed to set the token.
  expect(
    (
      await request.post(`http://127.0.0.1:${String(SERVER_PORT)}/api/internal/token`, {
        data: { token },
      })
    ).status(),
  ).toBe(204);
  try {
    await page.goto(`http://${lanAddress ?? ''}:${String(SERVER_PORT)}/`);
    await page.getByRole('button', { name: /Turn (on|off)/ }).click();
    const prompt = page.getByRole('dialog', { name: 'API token required' });
    await expect(prompt).toBeVisible();
    await prompt.getByLabel('Token').fill(token);
    await prompt.getByRole('button', { name: 'Save token' }).click();
    await expect(prompt).toBeHidden();
    await page.getByRole('button', { name: /Turn (on|off)/ }).click();
    await expect(prompt).toBeHidden();
  } finally {
    await request.post(`http://127.0.0.1:${String(SERVER_PORT)}/api/internal/token`, {
      data: { token: null },
    });
  }
});
