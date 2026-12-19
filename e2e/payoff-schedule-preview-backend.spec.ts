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
 * Quotes a payoff schedule against a real Fineract.
 *
 * The mocked spec proves what the form sends. Only the platform can prove the screen and the
 * engine agree on the answer, so the figures on screen are checked against the same calculation
 * asked for directly over the API, rather than against numbers written into this file. A
 * textbook amortisation would not match: the platform defaults to actual day counts, so the
 * first period of a 31-day January carries more interest than a flat monthly rate would give.
 *
 * Nothing is seeded and nothing is cleaned up. `POST /payoff-schedule-preview` reads nothing and
 * writes nothing, which is the whole reason the screen needs only the `LOAN` read permission.
 */

import type { APIRequestContext } from '@playwright/test';
import { test, expect } from './fixtures';
import { login } from './utils/fineract-login';
import { selectOption } from './utils/select-option';
import { API_BASE, createApiContext } from './utils/seed-api';

interface Installment {
  installmentNumber: number;
  dueDate: string;
  principalDue: number;
  interestDue: number;
  totalDue: number;
  outstandingPrincipalBalance: number;
}

interface Preview {
  numberOfInstallments: number;
  totalPrincipal: number;
  totalInterest: number;
  totalRepayment: number;
  installments: Installment[];
}

const AMOUNT = 250_000;
const RATE = 12;
const TERM_MONTHS = 12;

let api: APIRequestContext;
let currencyLabel: string;
let currencyCount: number;

/**
 * Clicks Calculate, then asks the platform for the very same thing over the API.
 *
 * Comparing against a body written into this file would compare two different questions: the
 * form defaults its start date to today, so a hard-coded date quietly changes the interest. The
 * screen's own request is the only payload guaranteed to be the one it rendered an answer for.
 */
async function calculateAndQuote(page: import('@playwright/test').Page): Promise<Preview> {
  const sent = page.waitForRequest('**/payoff-schedule-preview');
  await page.getByTestId('payoff-calculate').click();
  const body = (await sent).postDataJSON() as Record<string, unknown>;

  const res = await api.post(`${API_BASE}/payoff-schedule-preview`, { data: body });
  expect(res.ok(), `payoff-schedule-preview answered ${res.status()}`).toBe(true);
  return (await res.json()) as Preview;
}

/** `1,234.56`, as the screen's number pipe renders it. */
function formatted(value: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

test.describe('Payoff schedule preview against Fineract', () => {
  test.beforeAll(async () => {
    api = await createApiContext();
    const res = await api.get(`${API_BASE}/currencies`);
    expect(res.ok(), `GET /currencies answered ${res.status()}`).toBe(true);
    const body = (await res.json()) as {
      selectedCurrencyOptions?: { code: string; displayLabel?: string; name?: string }[];
    };
    const enabled = body.selectedCurrencyOptions ?? [];
    expect(
      enabled.length,
      'the organisation to have at least one currency enabled',
    ).toBeGreaterThan(0);
    currencyLabel = enabled[0].displayLabel ?? enabled[0].name ?? enabled[0].code;
    currencyCount = enabled.length;
  });

  test.afterAll(async () => {
    await api.dispose();
  });

  async function openAndFillTerms(page: import('@playwright/test').Page): Promise<void> {
    await login(page);
    await page.goto('/loans/payoff-preview');
    await expect(page.getByTestId('payoff-calculate')).toBeVisible();

    await page.getByTestId('payoff-amount').locator('input').fill(String(AMOUNT));
    await page.getByTestId('payoff-rate').locator('input').fill(String(RATE));
    await page.getByTestId('payoff-frequency-count').locator('input').fill('1');
    // The form preselects when the organisation runs exactly one currency, which is what the
    // platform itself treats as the default. Only a multi-currency tenant needs a choice made.
    if (currencyCount > 1) {
      await selectOption(page, 'Currency', currencyLabel);
    }
  }

  test('the quoted schedule matches what the platform calculates', async ({ page }) => {
    await openAndFillTerms(page);
    await page.getByTestId('payoff-term-count').locator('input').fill(String(TERM_MONTHS));

    const expected = await calculateAndQuote(page);
    await expect(page.getByTestId('payoff-result')).toBeVisible();

    await expect(page.getByTestId('payoff-total-instalments')).toHaveText(
      String(expected.numberOfInstallments),
    );
    await expect(page.getByTestId('payoff-total-principal')).toHaveText(
      formatted(expected.totalPrincipal),
    );
    await expect(page.getByTestId('payoff-total-interest')).toHaveText(
      formatted(expected.totalInterest),
    );
    await expect(page.getByTestId('payoff-total-repayment')).toHaveText(
      formatted(expected.totalRepayment),
    );

    const rows = page.locator('[data-testid="payoff-instalments"] tbody tr');
    await expect(rows).toHaveCount(expected.installments.length);

    // The first and last rows are where a rounding or ordering mistake shows: the first carries
    // the day-count decision, the last carries the balancing instalment.
    const first = expected.installments[0];
    await expect(rows.first()).toContainText(formatted(first.interestDue));
    await expect(rows.first()).toContainText(formatted(first.principalDue));

    const last = expected.installments.at(-1)!;
    await expect(rows.last()).toContainText(formatted(last.totalDue));
    // The schedule has to retire the balance, not merely look plausible.
    expect(last.outstandingPrincipalBalance).toBe(0);
    await expect(rows.last()).toContainText(formatted(0));
  });

  test('the caveat about holidays is shown with every result', async ({ page }) => {
    await openAndFillTerms(page);
    await page.getByTestId('payoff-term-count').locator('input').fill(String(TERM_MONTHS));
    await page.getByTestId('payoff-calculate').click();
    await expect(page.getByTestId('payoff-caveat')).toBeVisible();
  });

  test('a fixed payment quotes a schedule of its own length', async ({ page }) => {
    await openAndFillTerms(page);
    await page.getByTestId('payoff-mode-fixed').click();

    const fixedPayment = 25_000;
    await page.getByTestId('payoff-fixed-payment').locator('input').fill(String(fixedPayment));

    const expected = await calculateAndQuote(page);
    await expect(page.getByTestId('payoff-result')).toBeVisible();
    await expect(page.getByTestId('payoff-total-instalments')).toHaveText(
      String(expected.numberOfInstallments),
    );
    // The point of the mode: the platform decides how many periods it takes, and it is not the
    // term the other mode would have used.
    expect(expected.numberOfInstallments).not.toBe(TERM_MONTHS);
  });

  /**
   * The platform's refusal here is one of its good ones, naming both the payment and the
   * interest it fails to cover. The screen has to show that sentence rather than a generic
   * failure, because it is the only thing that tells the officer what to type instead.
   */
  test('a payment too small to cover the interest is refused in the platform’s own words', async ({
    page,
  }) => {
    await openAndFillTerms(page);
    await page.getByTestId('payoff-mode-fixed').click();
    await page.getByTestId('payoff-fixed-payment').locator('input').fill('10');

    await page.getByTestId('payoff-calculate').click();

    const error = page.getByTestId('payoff-error');
    await expect(error).toBeVisible();
    await expect(error).toContainText('does not cover the interest');
    await expect(page.getByTestId('payoff-result')).toHaveCount(0);
  });

  /**
   * The term-against-frequency rule is checked in the browser, so this never reaches the
   * platform. Asserted against a real backend anyway: if the guard ever stopped firing, the
   * request would go out and come back as
   * "Failed data validation due to: not.a.multiple.of.frequency.", which says nothing useful.
   */
  test('a term that is not a multiple of the frequency is refused before any request', async ({
    page,
  }) => {
    await openAndFillTerms(page);
    await page.getByTestId('payoff-frequency-count').locator('input').fill('5');
    await page.getByTestId('payoff-term-count').locator('input').fill('12');

    await expect(page.getByTestId('payoff-term-multiple-error')).toBeVisible();

    let requested = false;
    await page.route('**/payoff-schedule-preview', (route) => {
      requested = true;
      return route.continue();
    });
    // `app-button` renders an `ion-button`; the native control is inside its shadow root,
    // so the host carries no `disabled` to assert on.
    await expect(page.getByTestId('payoff-calculate').getByRole('button')).toBeDisabled();
    expect(requested).toBe(false);
  });
});
