import { test, expect } from '@playwright/test';
test('foundation clearly exposes safety and scope', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'A considered start',
  );
  await expect(page.getByLabel('Execution safeguards')).toContainText(
    'Paid execution disabled',
  );
  await expect(page.getByLabel('Execution safeguards')).toContainText(
    'External campaign writes disabled',
  );
  await expect(page.getByText(/No affiliation/)).toBeVisible();
});
