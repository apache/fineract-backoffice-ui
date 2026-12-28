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
 * Proof that a form field's visible label actually labels its control.
 *
 * `getByLabel` resolves a control by its accessible name coming from a real label association.
 * Before `app-form-field` the suite had **zero** such calls, and could not have had any: the
 * visible `ion-label` sat beside the control and named nothing, so every accessible name came
 * from a hand-repeated `[attr.aria-label]` instead (#287). These assertions pass only because
 * the label now lives in the control's own label slot.
 */

import { expect, test, type Page } from './fixtures';

async function signIn(page: Page): Promise<void> {
  await page.route(
    /\/(?:fineract-provider\/)?api\/v1\/(?:clients|loans|savingsaccounts)(?:\?|$)/,
    (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ json: { pageItems: [], totalFilteredRecords: 0 } })
        : route.fallback(),
  );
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
        permissions: ['ALL_FUNCTIONS'],
      },
    }),
  );
  await page.route('**/api/v1/configurations/name/enable-business-date**', (route) =>
    route.fulfill({ json: { name: 'enable-business-date', enabled: false } }),
  );
  await page.route('**/api/v1/businessdate**', (route) => route.fulfill({ json: [] }));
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

test.use({ viewport: { width: 1280, height: 900 } });

async function clickVisibleLabel(page: Page, text: string) {
  // Ionic forwards pointer events through its slotted label to the control.
  const label = page.getByText(text, { exact: true });
  await label.scrollIntoViewIfNeeded();
  const bounds = await label.boundingBox();
  if (!bounds) throw new Error(`Missing label: ${text}`);
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
}

for (const mode of ['create', 'edit'] as const) {
  test(`Groups ${mode} links the name label and preserves office selection`, async ({ page }) => {
    await signIn(page);
    await page.route('**/api/v1/configurations/name/enable-business-date**', (route) =>
      route.fulfill({ json: { name: 'enable-business-date', enabled: true } }),
    );
    await page.route('**/api/v1/businessdate**', (route) =>
      route.fulfill({ json: [{ type: 'BUSINESS_DATE', date: [2026, 5, 9] }] }),
    );
    await page.route('**/api/v1/offices**', (route) =>
      route.fulfill({
        json: [
          { id: 1, name: 'Head Office' },
          { id: 2, name: 'Branch Office' },
        ],
      }),
    );
    const editing = mode === 'edit';
    const endpoint = editing ? '/api/v1/groups/7' : '/api/v1/groups';
    await page.route(
      (url) => url.pathname.endsWith(endpoint),
      (route) =>
        route.fulfill({
          json:
            route.request().method() === 'GET'
              ? { id: 7, name: 'Garden Club', officeId: 1, active: true }
              : { resourceId: 7 },
        }),
    );
    await page.goto(editing ? '/groups/edit/7' : '/groups/create');
    const name = page.getByRole('textbox', { name: /Group Name/ });
    const save = page.getByRole('button', { name: 'Save' });
    await expect(name).toHaveValue(editing ? 'Garden Club' : '');
    await clickVisibleLabel(page, 'Group Name');
    await expect(name).toBeFocused();
    await name.fill('Garden Society');

    const picker = page.getByTestId('activationDate-picker');
    if (editing) {
      await expect(page.getByRole('button', { name: /Office.*Head Office/ })).toBeDisabled();
      await expect(picker).toHaveCount(0);
    } else {
      await expect(save).toBeDisabled();
      await clickVisibleLabel(page, 'Office');
      await page.getByRole('radio', { name: 'Branch Office' }).click();
      await page.getByRole('button', { name: /May 9, 2026/ }).click();
      await picker.getByRole('button', { name: /Friday, May 8/ }).click();
      await page.keyboard.press('Escape');
      await expect(picker).not.toBeVisible();
    }
    const request = page.waitForRequest(
      (req) =>
        new URL(req.url()).pathname.endsWith(endpoint) &&
        req.method() === (editing ? 'PUT' : 'POST'),
    );
    await save.click();
    const body = (await request).postDataJSON();
    if (editing) expect(body).toEqual({ name: 'Garden Society' });
    else {
      expect(body).toMatchObject({
        name: 'Garden Society',
        officeId: 2,
        activationDate: '2026-05-08',
        dateFormat: 'yyyy-MM-dd',
        active: true,
      });
    }
  });
}

test('a converted field is addressable by its visible label', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/v1/offices**', (route) =>
    route.fulfill({ json: [{ id: 1, name: 'Head Office', nameDecorated: 'Head Office' }] }),
  );

  await page.goto('/organization/offices/create');

  // The association, not a hand-written aria-label: filling through the label reaches the
  // control the label is for.
  const name = page.getByLabel('Office Name');
  await expect(name).toBeVisible();
  await name.fill('Branch Alpha');
  await expect(page.getByTestId('office-name-input').locator('input')).toHaveValue('Branch Alpha');

  // The accessible name carries the label text and not the asterisk's markup, so a required
  // field is still addressable by what it is called.
  await expect(page.getByRole('textbox', { name: /Office Name/ })).toHaveCount(1);

  // The optional field converted the same way, and the select too.
  await expect(page.getByLabel('External ID')).toBeVisible();
  await expect(page.getByLabel('Parent Office')).toBeVisible();
});

test('a date field is addressable by its label', async ({ page }) => {
  await signIn(page);
  await page.route('**/api/v1/offices**', (route) =>
    route.fulfill({ json: [{ id: 1, name: 'Head Office', nameDecorated: 'Head Office' }] }),
  );

  await page.goto('/organization/offices/create');

  // A date triad has no label slot — the control is a button whose name would otherwise be
  // whatever date it shows — so `app-date-field` names it by reference instead. Check the native
  // button, since getByLabel can also match a non-focusable host.
  const opening = page.getByRole('button', { name: /Opening Date/ });
  await expect(opening).toBeVisible();

  // And an unset picker says so rather than showing today, which reads as a chosen value.
  // This form defaults its opening date to the tenant's today, so the button shows a date
  // rather than the unset placeholder. The placeholder path is covered where it applies, in
  // the component's own spec.
  await expect(opening).not.toHaveText('');
});

async function openStaff(page: Page, path: string): Promise<void> {
  await signIn(page);
  await page.route('**/api/v1/offices**', (route) =>
    route.fulfill({ json: [{ id: 1, name: 'Head Office' }] }),
  );
  await page.route('**/api/v1/staff/7**', (route) =>
    route.fulfill({
      json: {
        id: 7,
        officeId: 1,
        firstname: 'Ada',
        lastname: 'Lovelace',
        joiningDate: '2026-01-05',
        isLoanOfficer: true,
        isActive: true,
      },
    }),
  );
  await page.goto('/organization/staff/' + path);
}

test('staff creation labels the date button and keeps required fields in the form', async ({
  page,
}) => {
  await openStaff(page, 'create');
  await expect(page.getByRole('button', { name: /Activation Date .+/ })).toBeEnabled();
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  const first = page.getByRole('textbox', { name: /First Name/ });
  await first.focus();
  await first.blur();
  await expect(page.getByTestId('staff-firstname-error')).toHaveId('staff-firstname-error');
  await first.fill('Ada');
  await expect(page.getByTestId('staff-firstname-error')).toBeHidden();
  await page.getByRole('textbox', { name: /Last Name/ }).fill('Lovelace');
  await page.getByTestId('staff-office-select').click();
  await page.getByRole('radio', { name: 'Head Office' }).click();
  await expect(save).toBeEnabled();
  await page.route('**/api/v1/staff**', (route) =>
    route.fulfill({ json: route.request().method() === 'POST' ? { resourceId: 7 } : [] }),
  );
  const create = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/staff'));
  await save.click();
  expect((await create).postDataJSON()).toEqual({
    officeId: 1,
    firstname: 'Ada',
    lastname: 'Lovelace',
    isLoanOfficer: false,
    isActive: true,
    forceStatus: false,
    joiningDate: expect.stringMatching(/^\d{2} [A-Za-z]+ \d{4}$/),
    dateFormat: 'dd MMMM yyyy',
    locale: 'en',
  });
  await expect(page).toHaveURL('/organization/staff');
});

test('staff edit names the disabled picker with the loaded date and preserves the update', async ({
  page,
}) => {
  await openStaff(page, 'edit/7');
  await expect(page.getByRole('button', { name: /Activation Date .*2026/ })).toBeDisabled();
  await expect(page.getByRole('button', { name: /Office.*Head Office/ })).toBeDisabled();
  const first = page.getByRole('textbox', { name: /First Name/ });
  await expect(first).toHaveValue('Ada');
  await expect(first).toBeDisabled();
  await expect(page.getByRole('textbox', { name: /Last Name/ })).toBeDisabled();
  await expect(page.getByRole('textbox', { name: 'Mobile No' })).toBeDisabled();
  await page.getByRole('textbox', { name: 'External ID' }).fill('E7');
  await page.route('**/api/v1/staff?**', (route) => route.fulfill({ json: [] }));
  const update = page.waitForRequest((r) => r.method() === 'PUT' && r.url().includes('/staff/7'));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await update).postDataJSON()).toEqual({ externalId: 'E7', isLoanOfficer: true });
  await expect(page).toHaveURL('/organization/staff');
});

async function clickCenterLabel(page: Page, text: string): Promise<void> {
  const label = page.getByText(text, { exact: true });
  await label.scrollIntoViewIfNeeded();
  const bounds = await label.boundingBox();
  if (!bounds) throw new Error(`Missing label: ${text}`);
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
}

for (const mode of ['create', 'edit'] as const) {
  test(`Centers ${mode} labels controls and preserves the submitted data`, async ({ page }) => {
    await signIn(page);
    await page.route('**/api/v1/configurations/name/enable-business-date**', (route) =>
      route.fulfill({ json: { name: 'enable-business-date', enabled: true } }),
    );
    await page.route('**/api/v1/businessdate**', (route) =>
      route.fulfill({ json: [{ type: 'BUSINESS_DATE', date: [2026, 5, 9] }] }),
    );
    await page.route('**/api/v1/offices**', (route) =>
      route.fulfill({
        json: [
          { id: 1, name: 'Head Office' },
          { id: 2, name: 'Branch Office' },
        ],
      }),
    );
    const editing = mode === 'edit';
    const endpoint = editing ? '/api/v1/centers/7' : '/api/v1/centers';
    await page.route(
      (url) => url.pathname.endsWith(endpoint),
      (route) =>
        route.fulfill({
          json:
            route.request().method() === 'GET'
              ? { id: 7, name: 'Garden Center', officeId: 1, active: false }
              : { resourceId: 7 },
        }),
    );
    await page.goto(editing ? '/centers/edit/7' : '/centers/create');
    const name = page.getByRole('textbox', { name: 'Center Name' });
    const save = page.getByRole('button', { name: 'Save' });
    await expect(name).toHaveValue(editing ? 'Garden Center' : '');
    await clickCenterLabel(page, 'Center Name');
    await expect(name).toBeFocused();
    await name.fill('Garden Society Center');

    if (editing) {
      await expect(page.getByRole('button', { name: /Office.*Head Office/ })).toBeDisabled();
      await expect(page.getByTestId('activationDate-picker')).toHaveCount(0);
    } else {
      await expect(save).toBeDisabled();
      await clickCenterLabel(page, 'Office');
      await page.getByRole('radio', { name: 'Branch Office' }).click();
    }
    const request = page.waitForRequest(
      (req) =>
        new URL(req.url()).pathname.endsWith(endpoint) &&
        req.method() === (editing ? 'PUT' : 'POST'),
    );
    await save.click();
    const body = (await request).postDataJSON();
    if (editing) {
      expect(body).toEqual({ name: 'Garden Society Center' });
    } else {
      expect(body).toMatchObject({
        name: 'Garden Society Center',
        officeId: 2,
        activationDate: '2026-05-09',
        dateFormat: 'yyyy-MM-dd',
        locale: 'en',
      });
    }
  });
}

for (const mode of ['create', 'edit'] as const) {
  test(
    'Payment Types ' + mode + ' labels controls and preserves the submitted values',
    async ({ page }) => {
      await signIn(page);
      const editing = mode === 'edit';
      const route = '/organization/payment-types';
      const endpoint = editing ? '/api/v1/paymenttypes/7' : '/api/v1/paymenttypes';
      await page.route('**/api/v1/paymenttypes**', (request) =>
        request.fulfill({
          json:
            request.request().method() === 'GET'
              ? new URL(request.request().url()).pathname.endsWith('/7')
                ? {
                    id: 7,
                    name: 'Bank Transfer',
                    description: 'Transfer',
                    position: 5,
                    isCashPayment: false,
                    isSystemDefined: false,
                  }
                : []
              : { resourceId: 7 },
        }),
      );
      await page.goto(editing ? route + '/edit/7' : route + '/create');

      const form = page.locator('app-payment-type-form');
      const name = form.getByRole('textbox', { name: /^Name[*]?$/ });
      const description = form.getByRole('textbox', { name: 'Description', exact: true });
      const position = form.getByRole('spinbutton', { name: 'Position', exact: true });
      const save = form.getByRole('button', { name: 'Save', exact: true });
      await expect(name).toHaveValue(editing ? 'Bank Transfer' : '');
      await expect(description).toHaveValue(editing ? 'Transfer' : '');
      await expect(position).toHaveValue(editing ? '5' : '');
      if (!editing) await expect(save).toBeDisabled();

      await clickVisibleLabel(page, 'Name');
      await expect(name).toBeFocused();
      await name.fill('Cash at Branch');
      await description.fill('Over the counter');
      await position.fill('2');
      const cashPayment = form.getByRole('checkbox', { name: 'Cash Payment', exact: true });
      await expect(cashPayment).not.toBeChecked();
      await cashPayment.press('Space');
      await expect(cashPayment).toBeChecked();
      const submitted = page.waitForRequest(
        (req) =>
          new URL(req.url()).pathname.endsWith(endpoint) &&
          req.method() === (editing ? 'PUT' : 'POST'),
      );
      await save.click();
      expect((await submitted).postDataJSON()).toEqual({
        name: 'Cash at Branch',
        description: 'Over the counter',
        position: 2,
        isCashPayment: true,
        isSystemDefined: false,
      });
      await expect(page).toHaveURL(route);
    },
  );
  test(`Client Address ${mode} associates the street label and preserves the request`, async ({
    page,
  }) => {
    await signIn(page);
    await page.route('**/api/v1/client/addresses/template**', (route) =>
      route.fulfill({
        json: {
          addressTypeIdOptions: [{ id: 2, name: 'Home' }],
          stateProvinceIdOptions: [{ id: 4, name: 'North Province' }],
          countryIdOptions: [{ id: 6, name: 'Example Country' }],
        },
      }),
    );
    const endpoint = '/api/v1/client/7/addresses';
    await page.route(
      (url) => url.pathname.endsWith(endpoint),
      (route) =>
        route.fulfill({
          json:
            route.request().method() === 'GET'
              ? [{ addressId: 9, addressTypeId: 2, addressLine1: '7 Cedar Lane', isActive: true }]
              : { resourceId: 9 },
        }),
    );
    const editing = mode === 'edit';
    await page.goto(editing ? '/clients/7/addresses/edit/9' : '/clients/7/addresses/create');
    const address = page.getByRole('textbox', { name: /^Address Line 1\*?$/ });
    await expect(address).toHaveValue(editing ? '7 Cedar Lane' : '');
    await clickVisibleLabel(page, 'Address Line 1');
    await expect(address).toBeFocused();
    await address.fill('9 Cedar Lane');
    const city = page.getByRole('textbox', { name: 'City', exact: true });
    await clickVisibleLabel(page, 'City');
    await expect(city).toBeFocused();
    await city.fill('Cedar City');
    await clickVisibleLabel(page, 'State');
    await page.getByRole('radio', { name: 'North Province', exact: true }).click();
    await clickVisibleLabel(page, 'Country');
    await page.getByRole('radio', { name: 'Example Country', exact: true }).click();
    if (!editing) {
      await clickVisibleLabel(page, 'Address Type');
      await page.getByRole('radio', { name: 'Home', exact: true }).click();
    }
    const write = page.waitForRequest(
      (request) =>
        new URL(request.url()).pathname.endsWith(endpoint) &&
        request.method() === (editing ? 'PUT' : 'POST'),
    );
    await page.getByTestId('address-submit-btn').click();
    const request = await write;
    expect(request.postDataJSON()).toMatchObject({
      addressTypeId: 2,
      addressLine1: '9 Cedar Lane',
      city: 'Cedar City',
      stateProvinceId: 4,
      countryId: 6,
      isActive: true,
    });
    if (editing) expect(request.postDataJSON()).toHaveProperty('addressId', 9);
    else expect(new URL(request.url()).searchParams.get('type')).toBe('2');
  });
}

test('Client Identifier labels match the controls and preserve the submitted values', async ({
  page,
}) => {
  await signIn(page);
  const endpoint = '/api/v1/clients/7/identifiers';
  await page.route(
    (url) => url.pathname.endsWith(endpoint + '/template'),
    (route) => route.fulfill({ json: { allowedDocumentTypes: [{ id: 21, name: 'Passport' }] } }),
  );
  await page.route(
    (url) => url.pathname.endsWith(endpoint),
    (route) => route.fulfill({ json: { resourceId: 9 } }),
  );
  await page.goto('/clients/7/identifiers/create');

  const save = page.getByRole('button', { name: 'Save', exact: true });
  const documentKey = page.getByRole('textbox', { name: /^Document Key\*?$/ });
  await expect(save).toBeDisabled();

  await clickVisibleLabel(page, 'Document Key');
  await expect(documentKey).toBeFocused();
  await documentKey.fill('PASSPORT-123');

  const description = page.getByRole('textbox', { name: 'Description', exact: true });
  await clickVisibleLabel(page, 'Description');
  await expect(description).toBeFocused();
  await description.fill('Replacement document');

  await clickVisibleLabel(page, 'Document Type');
  await page.getByRole('radio', { name: 'Passport', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Passport', exact: true })).toBeHidden();

  await expect(page.getByRole('button', { name: /^Status, Active$/ })).toBeVisible();
  await clickVisibleLabel(page, 'Status');
  await page.getByRole('radio', { name: 'Inactive', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Inactive', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: /^Status, Inactive$/ })).toBeVisible();

  const request = page.waitForRequest(
    (req) => req.method() === 'POST' && new URL(req.url()).pathname.endsWith(endpoint),
  );
  await save.click();
  expect((await request).postDataJSON()).toEqual({
    documentTypeId: 21,
    documentKey: 'PASSPORT-123',
    description: 'Replacement document',
    status: 'Inactive',
  });
});

for (const mode of ['create', 'edit'] as const) {
  test(`Family Member ${mode} labels match the controls and preserve the submitted values`, async ({
    page,
  }) => {
    await signIn(page);
    const editing = mode === 'edit';
    const members = '/api/v1/clients/7/familymembers';
    const endpoint = editing ? `${members}/8` : members;
    await page.route(
      (url) => url.pathname.endsWith(`${members}/template`),
      (route) =>
        route.fulfill({
          json: {
            relationshipIdOptions: [{ id: 1, name: 'Sibling' }],
            genderIdOptions: [{ id: 2, name: 'Female' }],
            maritalStatusIdOptions: [{ id: 3, name: 'Single' }],
            professionIdOptions: [{ id: 4, name: 'Farmer' }],
          },
        }),
    );
    await page.route(
      (url) => url.pathname.endsWith(endpoint),
      (route) =>
        route.fulfill({
          json:
            route.request().method() === 'GET'
              ? {
                  id: 8,
                  firstName: 'Old',
                  lastName: 'Name',
                  relationshipId: 1,
                  dateOfBirth: '1980-04-30',
                  isDependent: false,
                }
              : { clientId: 7, resourceId: 8 },
        }),
    );
    await page.goto(`/clients/7/family-members/${editing ? 'edit/8' : 'create'}`);

    const form = page.locator('app-client-family-member-form');
    await expect(form.getByRole('textbox', { name: /^First Name\*?$/ })).toHaveValue(
      editing ? 'Old' : '',
    );

    for (const [label, value] of [
      ['First Name', 'Asha'],
      ['Middle Name', 'Devi'],
      ['Last Name', 'Kumar'],
      ['Qualification', 'Diploma'],
      ['Mobile No', '5550100'],
    ]) {
      const input = form.getByRole('textbox', { name: new RegExp(`^${label}\\*?$`) });
      await clickVisibleLabel(page, label);
      await expect(input).toBeFocused();
      await input.fill(value);
    }
    const age = form.getByRole('spinbutton', { name: 'Age', exact: true });
    await clickVisibleLabel(page, 'Age');
    await expect(age).toBeFocused();
    await age.fill('46');

    for (const [label, option] of [
      ['Relationship', 'Sibling'],
      ['Gender', 'Female'],
      ['Marital Status', 'Single'],
      ['Profession', 'Farmer'],
    ]) {
      await clickVisibleLabel(page, label);
      const choice = page.getByRole('radio', { name: option, exact: true });
      await choice.click();
      await expect(choice).toBeHidden();
      await expect(
        form.getByRole('button', { name: new RegExp(`^${label}\\*?, ${option}$`) }),
      ).toBeVisible();
    }

    await expect(form.getByRole('button', { name: /^Date of Birth/ })).toBeVisible();
    await form.getByRole('switch', { name: 'Is Dependent', exact: true }).click();

    const submitted = page.waitForRequest(
      (req) =>
        new URL(req.url()).pathname.endsWith(endpoint) &&
        req.method() === (editing ? 'PUT' : 'POST'),
    );
    await form.getByRole('button', { name: 'Save', exact: true }).click();
    expect((await submitted).postDataJSON()).toEqual({
      firstName: 'Asha',
      middleName: 'Devi',
      lastName: 'Kumar',
      relationshipId: 1,
      genderId: 2,
      maritalStatusId: 3,
      professionId: 4,
      qualification: 'Diploma',
      mobileNumber: '5550100',
      age: 46,
      isDependent: true,
      ...(editing ? { dateOfBirth: '30 April 1980' } : {}),
      dateFormat: 'dd MMMM yyyy',
      locale: 'en',
    });
  });
}
