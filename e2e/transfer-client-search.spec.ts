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

/**
 * The client pickers of the transfer forms (#956). They used to offer the first page of clients
 * only, so any client after it could not be chosen.
 */

import { test, expect, Page } from './fixtures';

const CLIENTS = Array.from({ length: 25 }, (_, index) => ({
  id: index + 1,
  accountNo: String(index + 1).padStart(6, '0'),
  displayName: `Client ${String(index + 1).padStart(2, '0')}`,
}));

async function signIn(page: Page): Promise<void> {
  await page.route('**/config.json*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ fineractApiUrl: '/api/v1', defaultTenant: 'default' }),
    });
  });
  await page.route('**/api/v1/authentication**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        username: 'mifos',
        userId: 1,
        base64EncodedAuthenticationKey: 'YmFzZTY0',
        authenticated: true,
        officeId: 1,
        officeName: 'Head Office',
        permissions: ['ALL_FUNCTIONS'],
      }),
    });
  });
  await page.route('**/api/v1/businessdate**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ type: 'BUSINESS_DATE', date: [2026, 9, 27] }]),
    });
  });
  await page.route('**/api/v1/offices**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 1, name: 'Head Office' }]),
    });
  });
  // Pages and filters the way Fineract does, so only a server search can reach every client.
  await page.route(/\/api\/v1\/clients(\?|$)/, async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const term = params.get('displayName') ?? '';
    const found = CLIENTS.filter((client) => client.displayName.includes(term));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        totalFilteredRecords: found.length,
        pageItems: found.slice(0, Number(params.get('limit') ?? 10)),
      }),
    });
  });
  await page.route('**/api/v1/clients/*/accounts**', async (route) => {
    const clientId = Number(
      route
        .request()
        .url()
        .match(/clients\/(\d+)/)?.[1],
    );
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        savingsAccounts: [{ id: clientId * 100, accountNo: `S${clientId}`, productName: 'Basic' }],
      }),
    });
  });

  await page.goto('/login');
  await page.locator('#tenantId').fill('default');
  await page.locator('#username').fill('mifos');
  await page.locator('#password').fill('password');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL('/dashboard');
}

for (const { path, picker } of [
  { path: '/transfers/account-transfer', picker: 'transfer' },
  { path: '/transfers/standing-instructions/create', picker: 'instruction' },
]) {
  test(`${path} can pick a client beyond the first page`, async ({ page }) => {
    await signIn(page);
    await page.goto(path);
    const trigger = page.getByTestId(`${picker}-from-client-select`);
    await trigger.click();

    const modal = page.getByTestId(`${picker}-from-client-select-modal`);
    await expect(modal.getByTestId('searchable-select-option-1')).toBeVisible();
    await expect(modal.getByTestId('searchable-select-count')).toContainText('25');
    await expect(modal.getByTestId('searchable-select-option-25')).toHaveCount(0);

    await modal.locator('[data-testid="searchable-select-search"] input').fill('Client 25');
    const accounts = page.waitForRequest('**/api/v1/clients/25/accounts**');
    await modal.getByTestId('searchable-select-option-25').click();
    await accounts;
    await expect(trigger).toContainText('Client 25 (000025)');
  });
}
