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
 * The client photo in the client view header, against mocks (#796).
 *
 * The mocks answer the way a running Fineract was measured to: `imagePresent` appears on
 * `GET /clients/{id}` only when there is a photo, `GET …/images` answers `text/plain` holding a
 * data URL, `POST` takes multipart form data and replaces the photo, and `DELETE` removes it.
 * Mocked because the assertions are about the request the page builds — the part name, the
 * file name and the part type — which a live platform does not show a test.
 *
 *   npx playwright test e2e/client-photo.spec.ts --project=mocked
 */

import { devices } from '@playwright/test';

import { expect, test, type Page } from './fixtures';
import { confirmDialog, menuItem } from './utils/ionic-locators';

const CLIENT_ID = 4711;
const HEAD_OFFICE = 'Head Office';
const MENU_TRIGGER = '#clientActionsMenu-trigger';
/** A valid 1×1 transparent PNG — small enough to inline, real enough for the browser to draw. */
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const PNG_DATA_URL = `data:image/png;base64,${PNG_BASE64}`;

const ALL_FUNCTIONS = ['ALL_FUNCTIONS'];

/** Matches `/api/v1/clients/{CLIENT_ID}{suffix}` exactly, whatever the query string. */
const clientPath = (suffix: string) => (url: URL) =>
  url.pathname === `/api/v1/clients/${CLIENT_ID}${suffix}`;

/** What the page sent to the images endpoint, and how often it read the client. */
interface Probe {
  imageReads: string[];
  uploads: { contentType: string; body: string }[];
  deletes: number;
  clientReads: number;
}

async function openClient(
  page: Page,
  { photo, permissions = ALL_FUNCTIONS }: { photo: boolean; permissions?: string[] },
): Promise<Probe> {
  const probe: Probe = { imageReads: [], uploads: [], deletes: 0, clientReads: 0 };
  let hasPhoto = photo;

  // Registered first, so it answers only what nothing below does. Nothing reaches a real server:
  // with a local Fineract behind the dev proxy, a stray request answers 401 to the mocked
  // credentials and the application signs out mid-test.
  await page.route('**/api/v1/**', (route) =>
    route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }),
  );
  // The dashboard's counts, requested on the way in after sign-in.
  await page.route(/\/api\/v1\/(clients|loans|savingsaccounts)\?/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ totalFilteredRecords: 0, pageItems: [] }),
    }),
  );
  await page.route('**/api/v1/configurations/name/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ name: 'enable-business-date', enabled: false }),
    }),
  );
  await page.route('**/config.json*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ fineractApiUrl: '/api/v1', defaultTenant: 'default' }),
    }),
  );
  await page.route('**/api/v1/authentication**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        username: 'photo.reviewer',
        userId: 1,
        base64EncodedAuthenticationKey: 'cGhvdG8ucmV2aWV3ZXI6aW52ZW50ZWQ=',
        authenticated: true,
        officeId: 1,
        officeName: HEAD_OFFICE,
        permissions,
      }),
    }),
  );

  await page.route(clientPath(''), (route) => {
    probe.clientReads++;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: CLIENT_ID,
        accountNo: '000004711',
        displayName: 'Amara Okafor',
        firstname: 'Amara',
        lastname: 'Okafor',
        officeId: 1,
        officeName: HEAD_OFFICE,
        status: { id: 300, code: 'clientStatusType.active', value: 'Active' },
        activationDate: [2026, 1, 15],
        timeline: { submittedOnDate: [2026, 1, 10] },
        // As Fineract sends it: present with an id when there is a photo, absent otherwise.
        ...(hasPhoto ? { imageId: 9, imagePresent: true } : {}),
      }),
    });
  });

  await page.route(clientPath('/images'), async (route) => {
    const request = route.request();
    switch (request.method()) {
      case 'GET':
        probe.imageReads.push(request.url());
        return hasPhoto
          ? route.fulfill({ status: 200, contentType: 'text/plain', body: PNG_DATA_URL })
          : route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      case 'POST':
        probe.uploads.push({
          contentType: request.headers()['content-type'] ?? '',
          body: request.postDataBuffer()?.toString('latin1') ?? '',
        });
        hasPhoto = true;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ resourceId: 9 }),
        });
      case 'DELETE':
        probe.deletes++;
        hasPhoto = false;
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ resourceId: CLIENT_ID, resourceIdentifier: 'clients' }),
        });
      default:
        return route.continue();
    }
  });

  await page.route(clientPath('/accounts'), (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ loanAccounts: [], savingsAccounts: [] }),
    }),
  );
  await page.route(/\/api\/v1\/accounts\/share/, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ totalFilteredRecords: 0, pageItems: [] }),
    }),
  );
  // Everything the detail tabs fetch on the way in, left empty.
  await page.route(
    /\/api\/v1\/(datatables|clients\/\d+\/(addresses|documents|identifiers|familymembers)|.*\/notes)/,
    (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/login');
  await page.locator('#tenantId').fill('default');
  await page.locator('#username').fill('photo.reviewer');
  await page.locator('#password').fill('invented-for-mocks');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL('/dashboard');

  await page.goto(`/clients/view/${CLIENT_ID}`);
  await expect(page.getByTestId('client-avatar')).toBeVisible();
  return probe;
}

test.describe('Client photo', () => {
  test('shows the photo when the client has one, asking for a thumbnail', async ({ page }) => {
    const probe = await openClient(page, { photo: true });

    const img = page.getByTestId('client-avatar-img');
    await expect(img).toHaveAttribute('src', PNG_DATA_URL);
    await expect(img).toHaveAttribute('alt', 'Photo of Amara Okafor');
    // Drawn, not merely present — a data URL the CSP or the browser refused would be 0×0.
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBe(1);
    expect(new URL(probe.imageReads[0]).searchParams.get('maxWidth')).toBe('128');
  });

  test('shows initials, and asks for no photo, when the client has none', async ({ page }) => {
    const probe = await openClient(page, { photo: false });

    await expect(page.getByTestId('client-avatar-initials')).toHaveText('AO');
    await expect(page.getByTestId('client-avatar-img')).toHaveCount(0);
    expect(probe.imageReads).toEqual([]);
  });

  test('uploads a chosen photo as real multipart, named by its real type, and shows it in place', async ({
    page,
  }) => {
    const probe = await openClient(page, { photo: false });
    const readsBefore = probe.clientReads;

    await page.locator(MENU_TRIGGER).click();
    const upload = page.getByTestId('client-upload-photo-action');
    await expect(upload).toContainText('Upload Photo');
    // No photo yet, so there is nothing to remove.
    await expect(page.getByTestId('client-remove-photo-action')).toHaveCount(0);
    // A desktop has no camera to point at a client: Take Photo is for touch devices only.
    await expect(page.getByTestId('client-take-photo-action')).toHaveCount(0);

    const chooser = page.waitForEvent('filechooser');
    await upload.click();
    // A PNG under a .jpg name: what the page sends must follow the bytes, not the name.
    await (
      await chooser
    ).setFiles({
      name: 'portrait.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from(PNG_BASE64, 'base64'),
    });

    await expect(page.getByTestId('client-avatar-img')).toHaveAttribute('src', PNG_DATA_URL);
    await expect(page.locator('ion-toast.success-toast')).toHaveJSProperty(
      'message',
      'Photo uploaded.',
    );

    expect(probe.uploads).toHaveLength(1);
    const [sent] = probe.uploads;
    expect(sent.contentType).toMatch(/^multipart\/form-data; boundary=/);
    expect(sent.body).toContain('name="file"; filename="photo.png"');
    expect(sent.body).toContain('Content-Type: image/png');
    // Shown without reloading the client.
    expect(probe.clientReads).toBe(readsBefore);

    await page.locator(MENU_TRIGGER).click();
    await expect(page.getByTestId('client-upload-photo-action')).toContainText('Replace Photo');
    await expect(page.getByTestId('client-remove-photo-action')).toBeVisible();
  });

  test('refuses a file that is not a JPEG or PNG, without sending it', async ({ page }) => {
    const probe = await openClient(page, { photo: false });

    await page.getByTestId('client-photo-input').setInputFiles({
      name: 'statement.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('%PDF-1.4\n%%EOF\n'),
    });

    await expect(page.locator('ion-toast.error-toast')).toHaveJSProperty(
      'message',
      'Choose a JPEG or PNG image.',
    );
    expect(probe.uploads).toEqual([]);
  });

  test('removes the photo after confirmation, and keeps it when cancelled', async ({ page }) => {
    const probe = await openClient(page, { photo: true });
    await expect(page.getByTestId('client-avatar-img')).toBeVisible();

    await page.locator(MENU_TRIGGER).click();
    await page.getByTestId('client-remove-photo-action').click();
    await confirmDialog(page).getByTestId('confirm-dialog-cancel').click();
    await expect(confirmDialog(page)).toHaveCount(0);
    expect(probe.deletes).toBe(0);
    await expect(page.getByTestId('client-avatar-img')).toBeVisible();

    await page.locator(MENU_TRIGGER).click();
    await page.getByTestId('client-remove-photo-action').click();
    await confirmDialog(page).getByTestId('confirm-dialog-confirm').click();

    await expect(page.getByTestId('client-avatar-initials')).toHaveText('AO');
    await expect(page.getByTestId('client-avatar-img')).toHaveCount(0);
    expect(probe.deletes).toBe(1);
  });

  test('disables the photo actions, naming the permission, for a user who lacks it', async ({
    page,
  }) => {
    await openClient(page, {
      photo: true,
      permissions: ['READ_CLIENT', 'READ_DOCUMENT', 'READ_CLIENTCHARGE'],
    });

    await page.locator(MENU_TRIGGER).click();
    const upload = menuItem(page, 'Replace Photo');
    const remove = menuItem(page, 'Remove Photo');
    await expect(upload).toHaveAttribute('aria-disabled', 'true');
    await expect(upload).toHaveAttribute('title', /CREATE_CLIENTIMAGE/);
    await expect(remove).toHaveAttribute('aria-disabled', 'true');
    await expect(remove).toHaveAttribute('title', /DELETE_CLIENTIMAGE/);
  });
});

/**
 * On a phone, the camera. Android 14+ answers an image-only file input with its photo picker,
 * which offers no camera — measured on a real device for #796 — so "Take Photo" opens a second
 * input carrying `capture`. Emulated as the `mobile` project does (Pixel 7: touch, coarse pointer).
 * The fields are named one by one, as in `batch-api-operations.spec.ts`: the descriptor's
 * `defaultBrowserType` forces a new browser, which Playwright refuses inside a describe.
 */

test.describe('Client photo on a phone', () => {
  test.use({
    userAgent: devices['Pixel 7'].userAgent,
    viewport: devices['Pixel 7'].viewport,
    deviceScaleFactor: devices['Pixel 7'].deviceScaleFactor,
    isMobile: devices['Pixel 7'].isMobile,
    hasTouch: devices['Pixel 7'].hasTouch,
  });

  test('offers Take Photo, which opens the rear camera and uploads through the same pipeline', async ({
    page,
  }) => {
    const probe = await openClient(page, { photo: false });
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);

    await page.locator(MENU_TRIGGER).click();
    // Upload stays as it was, beside the new item, so the photo library is still reachable.
    await expect(page.getByTestId('client-upload-photo-action')).toContainText('Upload Photo');
    const take = page.getByTestId('client-take-photo-action');
    await expect(take).toContainText('Take Photo');
    await expect(take).not.toHaveAttribute('aria-disabled', 'true');

    const chooser = page.waitForEvent('filechooser');
    await take.click();
    const camera = await chooser;
    // The input the item opened is the camera's, not the library's.
    expect(await camera.element().getAttribute('capture')).toBe('environment');
    expect(await camera.element().getAttribute('accept')).toBe('image/jpeg,image/png');
    await camera.setFiles({
      name: 'IMG_20261129_101500.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from(PNG_BASE64, 'base64'),
    });

    await expect(page.getByTestId('client-avatar-img')).toHaveAttribute('src', PNG_DATA_URL);
    expect(probe.uploads).toHaveLength(1);
    const [sent] = probe.uploads;
    expect(sent.contentType).toMatch(/^multipart\/form-data; boundary=/);
    // Named and typed by its bytes, exactly as an uploaded file is.
    expect(sent.body).toContain('name="file"; filename="photo.png"');
    expect(sent.body).toContain('Content-Type: image/png');
  });

  test('disables Take Photo, naming the permission, for a user without CREATE_CLIENTIMAGE', async ({
    page,
  }) => {
    await openClient(page, {
      photo: false,
      permissions: ['READ_CLIENT', 'READ_DOCUMENT', 'READ_CLIENTCHARGE'],
    });

    await page.locator(MENU_TRIGGER).click();
    const take = page.getByTestId('client-take-photo-action');
    await expect(take).toHaveAttribute('aria-disabled', 'true');
    await expect(take).toHaveAttribute('title', /CREATE_CLIENTIMAGE/);
  });
});
