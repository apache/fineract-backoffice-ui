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

import { randomUUID } from 'node:crypto';
import type { APIRequestContext } from '@playwright/test';
import { test, expect } from './fixtures';
import { login } from './utils/fineract-login';
import {
  createApiContext,
  API_BASE,
  activateSavingsAccount,
  fineractDate,
  seedSubmittedSavingsAccount,
} from './utils/seed-api';
import { selectInDialog } from './utils/select-in-dialog';

async function post(api: APIRequestContext, path: string, data: unknown) {
  const response = await api.post(`${API_BASE}${path}`, { data });
  expect(response.ok(), `${path}: ${await response.text()}`).toBe(true);
  return response.json() as Promise<{ resourceId: number; savingsId: number }>;
}

for (const width of [1280, 412]) {
  test(`template filters accounts and completes a USD transfer at ${width}px`, async ({ page }) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width, height: 900 });
    const api = await createApiContext();
    try {
      const sender = await seedSubmittedSavingsAccount(api, 'E2ETransferSender');
      const recipient = await seedSubmittedSavingsAccount(api, 'E2ETransferRecipient');
      await activateSavingsAccount(api, sender.savingsId);
      await activateSavingsAccount(api, recipient.savingsId);
      await post(api, `/savingsaccounts/${sender.savingsId}/transactions?command=deposit`, {
        transactionDate: fineractDate(),
        transactionAmount: 500,
        paymentTypeId: 1,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
      });
      const currenciesResponse = await api.get(`${API_BASE}/currencies`);
      expect(currenciesResponse.ok()).toBe(true);
      const currencies = (await currenciesResponse.json()) as {
        selectedCurrencyOptions: { code: string }[];
      };
      const updated = await api.put(`${API_BASE}/currencies`, {
        data: {
          currencies: [
            ...new Set([
              ...currencies.selectedCurrencyOptions.map((currency) => currency.code),
              'INR',
            ]),
          ],
        },
      });
      expect(updated.ok()).toBe(true);
      const { resourceId: productId } = await post(api, '/savingsproducts', {
        name: `Transfer INR ${randomUUID()}`,
        shortName: randomUUID().slice(0, 4),
        description: 'Transfer template currency control',
        currencyCode: 'INR',
        digitsAfterDecimal: 2,
        inMultiplesOf: 0,
        nominalAnnualInterestRate: 0,
        interestCompoundingPeriodType: 1,
        interestPostingPeriodType: 4,
        interestCalculationType: 1,
        interestCalculationDaysInYearType: 365,
        accountingRule: 1,
        locale: 'en',
      });
      const { savingsId: inrAccountId } = await post(api, '/savingsaccounts', {
        clientId: recipient.clientId,
        productId,
        submittedOnDate: fineractDate(),
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
      });
      await activateSavingsAccount(api, inrAccountId);
      const accountsResponse = await api.get(`${API_BASE}/clients/${recipient.clientId}/accounts`);
      expect(accountsResponse.ok()).toBe(true);
      const accounts = (await accountsResponse.json()) as {
        savingsAccounts: { id: number; accountNo: string }[];
      };
      const destination = accounts.savingsAccounts.find(
        (account) => account.id === recipient.savingsId,
      )!;
      const inrAccount = accounts.savingsAccounts.find((account) => account.id === inrAccountId)!;
      const balance = async (id: number) => {
        const response = await api.get(`${API_BASE}/savingsaccounts/${id}`);
        expect(response.ok()).toBe(true);
        return (await response.json()).summary.accountBalance as number;
      };
      expect(await balance(sender.savingsId)).toBe(500);
      expect(await balance(recipient.savingsId)).toBe(0);
      await login(page);
      await page.goto(
        `/transfers/account-transfer?fromOfficeId=1&fromClientId=${sender.clientId}&fromAccountType=2&fromAccountId=${sender.savingsId}`,
      );
      await expect(page.getByTestId('transfer-from-account-select')).toContainText('USD');
      const selectClient = async (id: number, name: string) => {
        await page.getByTestId('transfer-to-client-select').click();
        const modal = page.getByTestId('transfer-to-client-select-modal');
        await modal.locator('[data-testid="searchable-select-search"] input').fill(name);
        await modal.getByTestId(`searchable-select-option-${id}`).click();
      };
      await selectClient(sender.clientId, sender.clientName);
      await expect(page.locator('#transfer-to-account-select ion-select-option')).toHaveCount(0);
      await selectClient(recipient.clientId, recipient.clientName);
      const options = page.locator('#transfer-to-account-select ion-select-option');
      await expect(options).toHaveCount(1);
      await expect(options).toContainText(destination.accountNo);
      await expect(options).not.toContainText(inrAccount.accountNo);
      const destinationLabel = (await options.first().textContent())!.replace(/\s+/g, ' ').trim();
      await selectInDialog(page, page.locator('.transfer-form'), 'toAccountId', destinationLabel);
      await page.locator('#transfer-amount-input input').fill('100');
      await page
        .locator('#transfer-description-input textarea')
        .fill('Template-backed USD transfer');
      await test.info().attach(`transfer-template-${width}px`, {
        body: await page.locator('.transfer-form').screenshot(),
        contentType: 'image/png',
      });
      const sent = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' && response.url().endsWith('/accounttransfers'),
      );
      await page.getByTestId('transfer-submit-btn').click();
      const response = await sent;
      expect(response.ok(), await response.text()).toBe(true);
      await expect(page).toHaveURL(new RegExp(`/clients/view/${sender.clientId}$`));
      expect(await balance(sender.savingsId)).toBe(400);
      expect(await balance(recipient.savingsId)).toBe(100);
      expect(await balance(inrAccountId)).toBe(0);
    } finally {
      await api.dispose();
    }
  });
}
