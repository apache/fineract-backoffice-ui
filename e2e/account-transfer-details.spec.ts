/*
 * Licensed to the Apache Software Foundation (ASF) under one
 * or more contributor license agreements.  See the NOTICE file
 * distributed with this work for additional information
 * regarding copyright ownership.  The ASF licenses this file
 * to you under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License.  You may obtain a copy of the License at
 *
 *   http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied.  See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

import { expect, test, type Page } from './fixtures';

async function signIn(page: Page, permissions = ['READ_ACCOUNTTRANSFER']): Promise<void> {
  await page.route('**/config.json*', (route) =>
    route.fulfill({ json: { fineractApiUrl: '/api/v1', defaultTenant: 'default' } }),
  );
  await page.route('**/api/v1/authentication**', (route) =>
    route.fulfill({
      json: {
        username: 'mifos',
        userId: 1,
        base64EncodedAuthenticationKey: 'YmFzZTY0',
        authenticated: true,
        officeId: 1,
        officeName: 'Head Office',
        permissions,
      },
    }),
  );
  await page.route('**/api/v1/configurations/name/enable-business-date**', (route) =>
    route.fulfill({ json: { name: 'enable-business-date', enabled: true } }),
  );
  await page.route('**/api/v1/businessdate**', (route) =>
    route.fulfill({ json: [{ type: 'BUSINESS_DATE', date: [2026, 10, 15] }] }),
  );
  await page.route(/\/api\/v1\/(?:clients|loans|savingsaccounts)(?:\?|$)/, (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { pageItems: [], totalFilteredRecords: 0 } })
      : route.fallback(),
  );
  await page.route('**/api/v1/loans/due**', (route) =>
    route.fulfill({ json: { pageItems: [], totalFilteredRecords: 0 } }),
  );
  await page.route('**/api/v1/runreports/**', (route) =>
    route.fulfill({ json: { columnHeaders: [], data: [] } }),
  );
  await page.goto('/login');
  await page.locator('#tenantId').fill('default');
  await page.locator('#username').fill('mifos');
  await page.locator('#password').fill('password');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL('/dashboard');
}

const transfer = {
  id: 42,
  transferAmount: 12.345,
  transferDate: [2026, 12, 21],
  currency: { code: 'KWD', decimalPlaces: 3 },
  reversed: true,
  fromAccount: { id: 1, accountNo: '000001' },
  toAccount: { id: 2, accountNo: '000002' },
  fromAccountType: { value: 'Savings Account' },
  toAccountType: { value: 'Loan Account' },
  fromClient: { displayName: 'Alice' },
  toClient: { displayName: 'Bob' },
  fromOffice: { name: 'Head Office' },
  toOffice: { name: 'Branch' },
  transferDescription: 'Loan payment',
};

for (const width of [1280, 412]) {
  test(`opens transfer details at ${width}px and returns to history`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const requests: string[] = [];
    await page.route(/\/api\/v1\/accounttransfers(?:[/?]|$)/, (route) => {
      requests.push(route.request().url());
      return route.fulfill({
        json: /accounttransfers\/42/.test(route.request().url())
          ? transfer
          : { pageItems: [transfer], totalFilteredRecords: 1 },
      });
    });
    await signIn(page);
    await page.goto('/transfers/history');
    await page.getByRole('link', { name: '42', exact: true }).click();
    await expect(page).toHaveURL('/transfers/history/42');
    await expect(page.getByTestId('transfer-amount')).toHaveText('12.345 KWD');
    await expect(page.getByTestId('transfer-from')).toContainText('000001');
    await expect(page.getByTestId('transfer-to')).toContainText('Bob');
    await expect(page.getByTestId('transfer-details')).toContainText('Dec 21, 2026');
    await expect(
      page.getByTestId('transfer-details').locator('dd').filter({ hasText: /^Yes$/ }),
    ).toBeVisible();
    expect(requests.some((url) => /accounttransfers\/42(?:[?]|$)/.test(url))).toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.reload();
    await expect(page.getByTestId('transfer-amount')).toHaveText('12.345 KWD');
    await page.getByRole('link', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL('/transfers/history');
  });
}

test('shows a failed detail request and leaves a working route back', async ({ page }) => {
  await page.route('**/api/v1/accounttransfers/99', (route) =>
    route.fulfill({ status: 404, json: {} }),
  );
  await signIn(page);
  await page.goto('/transfers/history/99');
  await expect(page.getByTestId('transfer-details').getByRole('alert')).toHaveText(
    'Could not load the transfer details.',
  );
  await expect(page.getByTestId('transfer-amount')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Back', exact: true })).toBeVisible();
});

test('refuses a detail route without transfer read permission', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/api/v1/accounttransfers/42', (route) => {
    requests.push(route.request().url());
    return route.fulfill({ json: transfer });
  });
  await signIn(page, ['CREATE_ACCOUNTTRANSFER']);
  await page.goto('/transfers/history/42');
  await expect(page).toHaveURL(/\/forbidden(?:\?|$)/);
  expect(requests).toEqual([]);
});
