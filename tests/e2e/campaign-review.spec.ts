import { test, expect } from '@playwright/test';

test('local campaign console rejects cross-origin review requests', async ({
  request,
}) => {
  const result = await request.post('/api/demo/campaigns', {
    headers: { Origin: 'http://example.test' },
    data: { action: 'generate', marketId: 'SE', skuId: 'SKU01055' },
  });
  expect(result.status()).toBe(403);
});

test('rejects a selected synthetic draft and explains unavailable opportunities', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByLabel('Market', { exact: true }).selectOption('SE');
  const review = page.getByRole('region', { name: 'Campaign review' });
  await page.getByRole('button', { name: /SKU00758/ }).click();
  await review.getByRole('button', { name: 'Generate draft' }).click();
  await expect(review.getByRole('alert')).toContainText(
    'Select another opportunity',
  );
  await page.getByRole('button', { name: /SKU01055/ }).click();
  await review.getByRole('button', { name: 'Generate draft' }).click();
  await expect(
    review.getByRole('heading', { name: 'Commercial impact' }),
  ).toBeVisible();
  await review.getByRole('button', { name: 'Reject draft' }).click();
  await expect(review.getByText('Draft rejected')).toBeVisible();
  await expect(
    review.getByRole('button', { name: 'Simulate execution' }),
  ).toHaveCount(0);
});

test('completes inventory-to-simulation journey with visible verification evidence', async ({
  page,
}) => {
  await page.goto('/');
  await page
    .getByRole('combobox', { name: 'Market', exact: true })
    .selectOption('SE');
  await page.getByRole('button', { name: /SKU01055/ }).click();
  const review = page.getByRole('region', { name: 'Campaign review' });
  await review.getByRole('button', { name: 'Generate draft' }).click();
  await expect(
    review.getByText('Draft verified. Awaiting human review.'),
  ).toBeVisible();
  await expect(
    review.getByRole('button', { name: 'Simulate execution' }),
  ).toHaveCount(0);
  await review.getByRole('button', { name: 'Approve draft' }).click();
  await expect(review.getByText('Draft approved')).toBeVisible();
  await review.getByRole('button', { name: 'Simulate execution' }).click();
  await expect(review.getByText('Simulation recorded')).toBeVisible();
  const history = page.getByRole('region', {
    name: 'Simulated execution history',
  });
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await expect(history.getByRole('listitem')).toContainText('email simulation');
  await history
    .getByText('Simulated campaign performance', { exact: true })
    .click();
  const measurements = history.getByRole('table', {
    name: 'Simulated campaign results',
  });
  await expect(
    measurements.getByRole('columnheader', { name: 'Treatment' }),
  ).toBeVisible();
  await expect(
    measurements.getByRole('columnheader', { name: 'Control' }),
  ).toBeVisible();
  await expect(
    history.getByText('Estimated incremental net units'),
  ).toBeVisible();

  await expect(
    history.getByLabel('Session verification summary').locator('dd'),
  ).toHaveText(['1', '1']);
});

test('inventory remains keyboard-accessible and fits a narrow viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/');
  const skip = page.getByRole('link', { name: 'Skip to dashboard' });
  await page.keyboard.press('Tab');
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await expect(
    page.getByRole('combobox', { name: 'Market', exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
