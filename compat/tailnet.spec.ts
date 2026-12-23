import { expect, test } from '@playwright/test';

test('the page works in a real Backstage app', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));

  await page.goto('/');
  // Older apps always ask, and newer ones may sign guests in by themselves.
  const guest = page.getByRole('button', { name: 'Enter' });
  const link = page.getByRole('link', { name: 'Tailnet' });
  await expect(guest.or(link).first()).toBeVisible();
  if (await guest.isVisible()) await guest.click();
  await link.click();
  await expect(page).toHaveURL(/\/tailnet\/?$/);

  // The map, with data from the API through the proxy.
  const alex = page.getByRole('region', { name: 'alex' });
  await expect(alex).toBeVisible();
  await alex.getByRole('button', { name: /alex-laptop/ }).click();

  // One device, and back.
  const crumbs = page.getByRole('navigation', { name: 'Breadcrumb' });
  await expect(crumbs).toContainText('alex-laptop');
  await expect(page).toHaveURL(/\/tailnet\/?\?node=demo-alex-laptop/);
  await page.reload();
  await expect(crumbs).toContainText('alex-laptop');
  await crumbs.getByRole('link', { name: 'Map' }).click();
  await expect(alex).toBeVisible();

  // The other tab, which has a path of its own.
  await page.getByRole('tab', { name: 'Access' }).click();
  await expect(page).toHaveURL(/\/tailnet\/access/);
  for (const [label, name] of [
    ['From', 'alex-laptop'],
    ['To', 'server-1'],
  ]) {
    await page.getByLabel(label, { exact: true }).fill(name);
    await page.getByRole('option', { name }).click();
  }
  await expect(page.getByText('acls[2]').first()).toBeVisible();

  expect(errors).toEqual([]);
});
