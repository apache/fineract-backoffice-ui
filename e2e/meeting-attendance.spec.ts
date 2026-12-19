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

import { test, expect } from './fixtures';

test('updates attendance for a group meeting', async ({ page }) => {
  const meetings = '/api/v1/groups/7/meetings';
  const original = [{ clientId: 11, attendanceType: { id: 1 } }];
  const meeting = { id: 3, meetingDate: [2026, 9, 10], clientsAttendance: original };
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
        roles: [],
        permissions: ['ALL_FUNCTIONS'],
      },
    }),
  );
  await page.route('**/api/v1/businessdate**', (route) =>
    route.fulfill({ json: [{ type: 'BUSINESS_DATE', date: [2026, 9, 10] }] }),
  );
  await page.route(`**${meetings}`, (route) => route.fulfill({ json: [meeting] }));
  await page.route(`**${meetings}/template`, (route) =>
    route.fulfill({
      json: {
        clients: [
          { id: 11, displayName: 'Avery' },
          { id: 12, displayName: 'Blair' },
          { id: 13, displayName: 'Casey' },
        ],
        attendanceTypeOptions: [
          { id: 1, value: 'Present' },
          { id: 2, value: 'Absent' },
        ],
      },
    }),
  );
  await page.route(`**${meetings}/3**`, (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({ json: { resourceId: 3 } });
    }
    return route.fulfill({ json: meeting });
  });

  await page.goto('/login');
  await page.locator('#tenantId').fill('default');
  await page.locator('#username').fill('mifos');
  await page.locator('#password').fill('password');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL('/dashboard');

  await page.goto('/meetings/groups/7');
  await page.getByRole('button', { name: 'Record attendance' }).click();
  await expect(page.getByRole('button', { name: 'Avery' })).toHaveText('Present');
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await page.getByRole('button', { name: 'Blair' }).click();
  await page.getByTestId('searchable-select-option-2').click();

  const request = page.waitForRequest(
    (entry) => entry.method() === 'POST' && new URL(entry.url()).pathname === `${meetings}/3`,
  );
  await save.click();
  const saved = await request;
  expect(new URL(saved.url()).searchParams.get('command')).toBe('saveOrUpdateAttendance');
  expect(saved.postDataJSON()).toEqual({
    meetingAttendance: [{ clientId: 12, attendanceType: { id: 2 } }],
  });
  await expect(page.getByRole('heading', { name: 'Record attendance' })).toBeHidden();
});
