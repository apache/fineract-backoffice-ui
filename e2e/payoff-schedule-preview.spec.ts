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
 * What the payoff preview form sends, with no backend involved.
 *
 * The encoding is the part worth pinning here: the platform takes the frequency and the term as
 * single-unit ISO-8601 periods and refuses a term in a different unit, so `P1M` and `P12M` are a
 * contract and not a formatting detail. The backend spec proves the answer; this proves the ask.
 */

import { expect, test, type Page } from './fixtures';

const PREVIEW_URL = '**/api/v1/payoff-schedule-preview';

const SCHEDULE = {
  numberOfInstallments: 2,
  totalPrincipal: 100,
  totalInterest: 5,
  totalRepayment: 105,
  currencyCode: 'USD',
  term: 'P2M',
  installments: [
    {
      installmentNumber: 1,
      fromDate: '2027-01-01',
      dueDate: '2027-02-01',
      principalDue: 49,
      interestDue: 3,
      totalDue: 52,
      outstandingPrincipalBalance: 51,
    },
    {
      installmentNumber: 2,
      fromDate: '2027-02-01',
      dueDate: '2027-03-01',
      principalDue: 51,
      interestDue: 2,
      totalDue: 53,
      outstandingPrincipalBalance: 0,
    },
  ],
};

async function signIn(page: Page): Promise<void> {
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
  await page.route('**/api/v1/currencies**', (route) =>
    route.fulfill({
      json: {
        selectedCurrencyOptions: [
          { code: 'USD', displayLabel: 'US Dollar (USD)', decimalPlaces: 2 },
        ],
      },
    }),
  );
  await page.goto('/login');
  await page.locator('#tenantId').fill('default');
  await page.locator('#username').fill('mifos');
  await page.locator('#password').fill('password');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page).toHaveURL('/dashboard');
}

async function openForm(page: Page): Promise<void> {
  await signIn(page);
  await page.goto('/loans/payoff-preview');
  await expect(page.getByTestId('payoff-calculate')).toBeVisible();
  await page.getByTestId('payoff-amount').locator('input').fill('250000');
  await page.getByTestId('payoff-rate').locator('input').fill('12');
  await page.getByTestId('payoff-frequency-count').locator('input').fill('1');
}

test.describe('Payoff schedule preview', () => {
  test('the single enabled currency is chosen without asking', async ({ page }) => {
    await openForm(page);
    // The platform makes currencyCode optional only when there is exactly one, so the form
    // matches that rather than making the officer pick from a list of one.
    const sent = page.waitForRequest(PREVIEW_URL);
    await page.route(PREVIEW_URL, (route) => route.fulfill({ json: SCHEDULE }));
    await page.getByTestId('payoff-term-count').locator('input').fill('12');
    await page.getByTestId('payoff-calculate').click();
    expect((await sent).postDataJSON()).toMatchObject({ currencyCode: 'USD' });
  });

  test('sends the frequency and term as single-unit ISO-8601 periods', async ({ page }) => {
    await openForm(page);
    const sent = page.waitForRequest(PREVIEW_URL);
    await page.route(PREVIEW_URL, (route) => route.fulfill({ json: SCHEDULE }));
    await page.getByTestId('payoff-frequency-count').locator('input').fill('2');
    await page.getByTestId('payoff-term-count').locator('input').fill('12');
    await page.getByTestId('payoff-calculate').click();

    expect((await sent).postDataJSON()).toMatchObject({
      frequency: 'P2M',
      term: 'P12M',
      interestMethod: 'DECLINING_BALANCE',
      dateFormat: 'dd MMMM yyyy',
      locale: 'en',
      amount: 250_000,
      annualNominalInterestRate: 12,
    });
  });

  test('sends a fixed payment instead of a term, never both', async ({ page }) => {
    await openForm(page);
    await page.getByTestId('payoff-term-count').locator('input').fill('12');
    await page.getByTestId('payoff-mode-fixed').click();
    await page.getByTestId('payoff-fixed-payment').locator('input').fill('25000');

    const sent = page.waitForRequest(PREVIEW_URL);
    await page.route(PREVIEW_URL, (route) => route.fulfill({ json: SCHEDULE }));
    await page.getByTestId('payoff-calculate').click();

    const body = (await sent).postDataJSON() as Record<string, unknown>;
    expect(body['fixedPaymentAmount']).toBe(25_000);
    expect(body['term']).toBeUndefined();
  });

  test('renders the totals and one row per instalment, with the caveat', async ({ page }) => {
    await openForm(page);
    await page.route(PREVIEW_URL, (route) => route.fulfill({ json: SCHEDULE }));
    await page.getByTestId('payoff-term-count').locator('input').fill('12');
    await page.getByTestId('payoff-calculate').click();

    await expect(page.getByTestId('payoff-total-instalments')).toHaveText('2');
    await expect(page.getByTestId('payoff-total-interest')).toHaveText('5.00');
    await expect(page.getByTestId('payoff-total-repayment')).toHaveText('105.00');
    await expect(page.locator('[data-testid="payoff-instalments"] tbody tr')).toHaveCount(2);
    await expect(page.getByTestId('payoff-caveat')).toBeVisible();
  });

  test('shows the platform’s own refusal rather than a generic failure', async ({ page }) => {
    await openForm(page);
    await page.route(PREVIEW_URL, (route) =>
      route.fulfill({
        status: 400,
        json: {
          defaultUserMessage: 'Validation errors exist.',
          errors: [
            { defaultUserMessage: 'The fixedPaymentAmount 10.00 does not cover the interest' },
          ],
        },
      }),
    );
    await page.getByTestId('payoff-term-count').locator('input').fill('12');
    await page.getByTestId('payoff-calculate').click();

    await expect(page.getByTestId('payoff-error')).toContainText('does not cover the interest');
    // Suppressing the toast is deliberate: the message belongs beside the form, and a toast
    // would say the same thing and then take it away.
    await expect(page.locator('ion-toast')).toHaveCount(0);
  });

  /**
   * By role and name, because that is what a screen reader is given. The button lives in
   * `ion-select`'s shadow root, where an `aria-labelledby` left on the host names nothing: all
   * four of these used to compute to an empty name, or to the selected value alone.
   */
  test('every dropdown is announced with its label', async ({ page }) => {
    await openForm(page);
    for (const [testId, name] of [
      ['payoff-currency', /^Currency/],
      ['payoff-frequency-unit', /^Frequency unit Months$/],
      ['payoff-days-in-month', /^Days in month/],
      ['payoff-days-in-year', /^Days in year/],
    ] as const) {
      await expect(page.getByTestId(testId).getByRole('button')).toHaveAccessibleName(name);
    }
  });
});
