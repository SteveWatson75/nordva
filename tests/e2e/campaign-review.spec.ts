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
