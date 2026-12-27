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
import type { APIRequestContext } from '@playwright/test';
import { login } from './utils/fineract-login';
import {
  API_BASE,
  createApiContext,
  fineractDate,
  seedActiveLoanForClient,
  seedClient,
} from './utils/seed-api';

async function post(api: APIRequestContext, path: string, data: unknown): Promise<number> {
  const response = await api.post(`${API_BASE}${path}`, { data });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()).resourceId as number;
}
async function savings(
  api: APIRequestContext,
  clientId: number,
  currency: string,
): Promise<number> {
  const suffix = crypto.randomUUID().slice(0, 8);
  const productId = await post(api, '/savingsproducts', {
    name: `Refund ${suffix}`,
    shortName: suffix.slice(0, 4),
    currencyCode: currency,
    digitsAfterDecimal: 2,
    nominalAnnualInterestRate: 0,
    interestCompoundingPeriodType: 1,
    interestPostingPeriodType: 4,
    interestCalculationType: 1,
    interestCalculationDaysInYearType: 365,
    accountingRule: 1,
    locale: 'en',
  });
  const id = await post(api, '/savingsaccounts', {
    clientId,
    productId,
    submittedOnDate: fineractDate(),
    dateFormat: 'dd MMMM yyyy',
    locale: 'en',
  });
  await post(api, `/savingsaccounts/${id}?command=approve`, {
    approvedOnDate: fineractDate(),
    dateFormat: 'dd MMMM yyyy',
    locale: 'en',
  });
  await post(api, `/savingsaccounts/${id}?command=activate`, {
    activatedOnDate: fineractDate(),
    dateFormat: 'dd MMMM yyyy',
    locale: 'en',
  });
  return id;
}
async function read(api: APIRequestContext, path: string): Promise<Record<string, unknown>> {
  const response = await api.get(`${API_BASE}${path}`);
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

for (const width of [1280, 412]) {
  test(`refunds an advance payment into matching savings at ${width}px`, async ({
    page,
  }, testInfo) => {
    const api = await createApiContext();
    try {
      const currencies = await read(api, '/currencies');
      const codes = (currencies['selectedCurrencyOptions'] as { code: string }[]).map(
        (currency) => currency.code,
      );
      if (!codes.includes('INR')) {
        const response = await api.put(`${API_BASE}/currencies`, {
          data: { currencies: [...codes, 'INR'] },
        });
        expect(response.ok(), await response.text()).toBe(true);
      }
      const client = await seedClient(api, 'E2ERefund');
      const loanId = await seedActiveLoanForClient(api, client.clientId, 1000, 'E2ERefund');
      await post(api, `/loans/${loanId}/transactions?command=repayment`, {
        transactionDate: fineractDate(),
        transactionAmount: 200,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
      });
      const usd = await savings(api, client.clientId, 'USD');
      const inr = await savings(api, client.clientId, 'INR');
      const usdData = await read(api, `/savingsaccounts/${usd}`);
      const inrData = await read(api, `/savingsaccounts/${inr}`);
      const before = await read(api, `/loans/${loanId}`);
      expect(
        Number((before['summary'] as { principalOutstanding: string }).principalOutstanding),
      ).toBe(800);
      await page.setViewportSize({ width, height: 900 });
      await login(page);
      await page.goto(`/loans/view/${loanId}`);
      await page.locator('#loanMenu-trigger').click();
      await page.getByTestId('loan-refund-by-transfer-action').getByRole('link').click();
      const form = page.getByTestId('loan-refund-transfer');
      await expect(form.getByTestId('refund-available')).toHaveText('200.00 USD');
      await form.getByTestId('refund-savings').click();
      await expect(
        page.getByRole('radio', { name: String(inrData['accountNo']), exact: true }),
      ).toHaveCount(0);
      await page.getByRole('radio', { name: String(usdData['accountNo']), exact: true }).click();
      await form.getByTestId('refund-amount').getByRole('spinbutton').fill('100');
      await form.getByLabel('Description', { exact: true }).fill('Return advance payment');
      await form.getByTestId('refund-review-button').getByRole('button').click();
      await expect(form.getByTestId('refund-review')).toContainText(String(usdData['accountNo']));
      await testInfo.attach(`refund-review-${width}`, {
        body: await form.screenshot(),
        contentType: 'image/png',
      });
      const posted = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url().endsWith('/accounttransfers/refundByTransfer'),
      );
      await form.getByTestId('refund-confirm').getByRole('button').click();
      const response = await posted;
      expect(response.ok(), await response.text()).toBe(true);
      await expect(page).toHaveURL(`/loans/view/${loanId}`);
      const after = await read(api, `/loans/${loanId}`);
      expect(
        Number((after['summary'] as { principalOutstanding: string }).principalOutstanding),
      ).toBe(900);
      expect(Number((after['paidInAdvance'] as { paidInAdvance: string }).paidInAdvance)).toBe(100);
      const destination = await read(api, `/savingsaccounts/${usd}`);
      const excluded = await read(api, `/savingsaccounts/${inr}`);
      expect(Number((destination['summary'] as { accountBalance: string }).accountBalance)).toBe(
        100,
      );
      expect(Number((excluded['summary'] as { accountBalance: string }).accountBalance)).toBe(0);
      const detail = await read(api, `/accounttransfers/${(await response.json()).resourceId}`);
      expect((detail['fromAccount'] as { id: number }).id).toBe(loanId);
      expect((detail['toAccount'] as { id: number }).id).toBe(usd);
    } finally {
      await api.dispose();
    }
  });
}

test('a loan without an advance payment has no refund form', async ({ page }) => {
  const api = await createApiContext();
  try {
    const client = await seedClient(api, 'E2ENoRefund');
    const loanId = await seedActiveLoanForClient(api, client.clientId);
    await login(page);
    await page.goto(`/loans/${loanId}/refund-by-transfer`);
    const form = page.getByTestId('loan-refund-transfer');
    await expect(form.getByRole('status')).toContainText('no refundable advance');
    await expect(form.locator('form')).toHaveCount(0);
  } finally {
    await api.dispose();
  }
});
