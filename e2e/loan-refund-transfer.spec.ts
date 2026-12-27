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

async function signIn(
  page: Page,
  permissions = ['READ_LOAN', 'READ_ACCOUNTTRANSFER', 'REFUNDBYTRANSFER_ACCOUNTTRANSFER'],
): Promise<void> {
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

const refundTemplate = {
  fromAccount: { id: 7, accountNo: '000007' },
  fromClient: { id: 3, displayName: 'Alice' },
  fromOffice: { id: 1 },
  toClient: { id: 3 },
  currency: { code: 'USD', decimalPlaces: 2 },
  transferDate: '2026-10-15',
  transferAmount: '200.000000',
  toAccountOptions: [{ id: 8, accountNo: '000008', clientId: 3, currency: { code: 'USD' } }],
};

async function loan(page: Page): Promise<void> {
  await page.route('**/api/v1/loans/7', (route) =>
    route.fulfill({ json: { id: 7, clientId: 3, status: { active: true } } }),
  );
}

test('a refused save requires checking and refreshing balances before another attempt', async ({
  page,
}) => {
  await loan(page);
  let templateLoads = 0;
  let submissions = 0;
  await page.route('**/api/v1/accounttransfers/templateRefundByTransfer?**', (route) => {
    templateLoads++;
    return route.fulfill({
      json: { ...refundTemplate, transferAmount: templateLoads === 1 ? '200' : '50' },
    });
  });
  await page.route('**/api/v1/accounttransfers/refundByTransfer', (route) => {
    submissions++;
    return route.fulfill({ status: 403, json: { defaultUserMessage: 'Advance balance changed' } });
  });
  await signIn(page);
  await page.goto('/loans/7/refund-by-transfer');
  const form = page.getByTestId('loan-refund-transfer');
  await form.getByTestId('refund-savings').click();
  await page.getByRole('radio', { name: '000008', exact: true }).click();
  await form.getByTestId('refund-amount').getByRole('spinbutton').fill('100');
  await form.getByLabel('Description', { exact: true }).fill('Refund');
  await form.getByTestId('refund-review-button').getByRole('button').click();
  await form.getByTestId('refund-confirm').getByRole('button').click();
  await expect(form.getByRole('alert')).toContainText('Check the loan and savings transactions');
  await expect(form.getByTestId('refund-confirm')).toHaveCount(0);
  expect(submissions).toBe(1);
  await form.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(form.getByTestId('refund-available')).toHaveText('50.00 USD');
  await expect(form.getByTestId('refund-review-button').getByRole('button')).toBeDisabled();
  expect(submissions).toBe(1);
});

test('a failed template request leaves a retry and a route back', async ({ page }) => {
  await loan(page);
  await page.route('**/api/v1/accounttransfers/templateRefundByTransfer?**', (route) =>
    route.fulfill({ status: 500, json: {} }),
  );
  await signIn(page);
  await page.goto('/loans/7/refund-by-transfer');
  const form = page.getByTestId('loan-refund-transfer');
  await expect(form.getByRole('alert')).toContainText('could not be loaded');
  await expect(form.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await expect(form.getByRole('link', { name: 'Cancel', exact: true })).toHaveAttribute(
    'href',
    '/loans/view/7',
  );
});

test('a read-only user cannot enter the refund route', async ({ page }) => {
  await signIn(page, ['ALL_FUNCTIONS_READ']);
  await page.goto('/loans/7/refund-by-transfer');
  await expect(page).toHaveURL(/\/forbidden(?:\?|$)/);
  await expect(page.getByTestId('loan-refund-transfer')).toHaveCount(0);
});
