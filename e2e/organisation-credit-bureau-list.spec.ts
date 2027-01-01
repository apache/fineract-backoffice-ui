/*
 * Licensed to the Apache Software Foundation (ASF) under one or more
 * contributor license agreements. See the NOTICE file distributed with
 * this work for additional information regarding copyright ownership.
 * The ASF licenses this file to you under the Apache License, Version 2.0
 * (the "License"); you may not use this file except in compliance with
 * the License. You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { expect, test } from './fixtures';

test('lists active and inactive registrations with the same bureau ID', async ({
  page,
}, testInfo) => {
  await page.route('**/config.json*', (route) =>
    route.fulfill({ json: { fineractApiUrl: '/api/v1', defaultTenant: 'default' } }),
  );
  await page.route('**/api/v1/**', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/authentication**', (route) =>
    route.fulfill({
      json: {
        username: 'mifos',
        userId: 1,
        base64EncodedAuthenticationKey: 'YmFzZTY0',
        authenticated: true,
        officeId: 1,
        officeName: 'Head Office',
        permissions: ['UPDATE_CREDITBUREAU_CONFIGURATION'],
      },
    }),
  );
  await page.route('**/api/v1/CreditBureauConfiguration/organisationCreditBureau', (route) =>
    route.fulfill({
      json: [
        {
          organisationCreditBureauId: 1,
          creditBureauId: 2,
          alias: 'Fixture Active',
          creditBureauName: 'Fixture Bureau',
          active: true,
        },
        {
          organisationCreditBureauId: 2,
          creditBureauId: 2,
          alias: 'Fixture Inactive',
          creditBureauName: 'Fixture Bureau',
          active: false,
        },
      ],
    }),
  );

  await page.goto('/login');
  await page.locator('#tenantId').fill('default');
  await page.locator('#username').fill('mifos');
  await page.locator('#password').fill('password');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL('/dashboard');
  await page.goto('/system/credit-bureau-config');

  const table = page.getByRole('table', { name: 'Organisation Credit Bureaus' });
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(
    table
      .getByRole('row')
      .filter({ hasText: 'Fixture Active' })
      .getByRole('cell', { name: 'Active', exact: true }),
  ).toBeVisible();
  await expect(
    table
      .getByRole('row')
      .filter({ hasText: 'Fixture Inactive' })
      .getByRole('cell', { name: 'Inactive', exact: true }),
  ).toBeVisible();
  await testInfo.attach('organisation-credit-bureaus', {
    body: await table.screenshot(),
    contentType: 'image/png',
  });
});
