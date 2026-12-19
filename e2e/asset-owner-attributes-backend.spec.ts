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
 * The external asset owner attributes of a loan, against a real Fineract.
 *
 * Two things only the platform can settle, and both were wrong in the first draft of this
 * feature:
 *
 *   - A loan that has never been transferred answers `200` with an empty set, not a `404`. The
 *     tab therefore has to read "no attributes" as an answer and not as a failure, which is the
 *     difference between a reassuring screen and one that looks broken on every ordinary loan.
 *   - The attribute keys and values are a closed vocabulary. Correcting one to anything outside
 *     it is refused, so the screen reads the accepted values from the platform's own template
 *     rather than offering a text box.
 *
 * What is **not** covered here: a loan that actually carries attributes. They are copied onto a
 * loan when an asset owner transfer settles, and seeding an owner and a settled transfer is a
 * fixture this suite does not have. The editing path is covered by the component spec instead,
 * and that gap is deliberate rather than overlooked.
 */

import type { APIRequestContext } from '@playwright/test';
import { test, expect } from './fixtures';
import { login } from './utils/fineract-login';
import { API_BASE, createApiContext, seedActiveLoan } from './utils/seed-api';

interface AttributeTemplate {
  attributeKey: string;
  attributeValues: string[];
  multiValue?: boolean;
}

let api: APIRequestContext;
let loanId: number;

test.describe('External asset owner attributes against Fineract', () => {
  test.beforeAll(async () => {
    api = await createApiContext();
    ({ loanId } = await seedActiveLoan(api, 'AssetAttr'));
  });

  test.afterAll(async () => {
    await api.dispose();
  });

  test('a loan with no transfer answers an empty set rather than a 404', async () => {
    const res = await api.get(`${API_BASE}/external-asset-owners/loans/${loanId}/attributes`);
    expect(res.status(), 'an untransferred loan is still a valid question').toBe(200);
    const body = (await res.json()) as {
      attributes: unknown[];
      hasLoanLevelCopy: boolean;
      loanId: number;
    };
    expect(body.attributes).toEqual([]);
    expect(body.hasLoanLevelCopy).toBe(false);
    expect(body.loanId).toBe(loanId);
  });

  test('the template is the vocabulary the screen offers', async () => {
    const res = await api.get(`${API_BASE}/external-asset-owners/loan-product/template`);
    expect(res.ok(), `the attribute template answered ${res.status()}`).toBe(true);
    const template = (await res.json()) as AttributeTemplate[];

    expect(template.length, 'the platform to describe at least one attribute').toBeGreaterThan(0);
    for (const attribute of template) {
      expect(attribute.attributeKey, 'every definition to name its key').toBeTruthy();
      expect(
        attribute.attributeValues.length,
        `${attribute.attributeKey} to accept at least one value`,
      ).toBeGreaterThan(0);
    }

    // The flag the screen branches on. If this ever stops being multi-valued the tab should
    // start offering it for edit, and this is where that shows up.
    const excluded = template.find((a) => a.attributeKey === 'EXCLUDED_TRANSACTION_TYPES');
    expect(excluded, 'EXCLUDED_TRANSACTION_TYPES to be described').toBeDefined();
    expect(excluded?.multiValue).toBe(true);

    const settlement = template.find((a) => a.attributeKey === 'SETTLEMENT_MODEL');
    expect(settlement?.multiValue ?? false).toBe(false);
  });

  test('an invented key is refused, which is why the values are a choice', async () => {
    const res = await api.put(`${API_BASE}/external-asset-owners/loans/${loanId}/attributes`, {
      data: { attributeKey: 'NOT_A_REAL_KEY', attributeValue: 'anything' },
    });
    expect(res.status()).toBe(403);
    const body = (await res.json()) as { errors?: { userMessageGlobalisationCode?: string }[] };
    expect(body.errors?.[0]?.userMessageGlobalisationCode).toContain('invalidSettlementAttribute');
  });

  test('the tab reports no attributes rather than an error', async ({ page }) => {
    await login(page);
    await page.goto(`/loans/view/${loanId}`);
    await page.getByTestId('loan-tab-asset-transfers').click();

    const section = page.getByTestId('asset-owner-attributes');
    await expect(section).toBeVisible();
    await expect(page.getByTestId('asset-owner-attributes-none')).toBeVisible();
    await expect(page.getByTestId('asset-owner-attributes-error')).toHaveCount(0);
  });
});
