import { test, expect } from '@playwright/test';

test('inventory dashboard exposes scope and responds to filters and selection', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Stock overview',
  );
  await expect(page.getByLabel('Execution safeguards')).toContainText(
    'Paid execution disabled',
  );
  await expect(page.getByLabel('Execution safeguards')).toContainText(
    'External campaign writes disabled',
  );
  await expect(page.getByText(/No affiliation/)).toBeVisible();
  await page.getByLabel('Market', { exact: true }).selectOption('SE');
  await expect(
    page.getByRole('cell', { name: 'Germany', exact: true }),
  ).toHaveCount(0);
  const table = page.getByRole('table');
  await expect(table.getByRole('row')).toHaveCount(11);
  const selected = table.getByRole('button').nth(1);
  const sku = await selected.locator('small').innerText();
  await selected.click();
  await expect(selected).toHaveAttribute('aria-pressed', 'true');
  const detail = page
    .getByRole('region')
    .filter({ has: page.getByRole('heading', { name: 'Why it ranks' }) });
  await expect(detail.getByText(sku, { exact: true })).toBeVisible();
  await expect(
    detail.getByRole('heading', { name: 'Why it ranks' }),
  ).toBeVisible();
  await expect(
    detail.getByText('Weeks of stock', { exact: true }),
  ).toBeVisible();
});
