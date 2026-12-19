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

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import {
  PAYOFF_SCHEDULE_PREVIEW_API,
  type PayoffCurrencyOption,
  type PayoffSchedule,
} from '../../core/adapters';
import { createSpyObj, SpyObj } from '../../testing/mocks';
import { provideTranslateTesting } from '../../testing/i18n-testing';
import { PayoffSchedulePreviewComponent } from './payoff-schedule-preview.component';

const USD: PayoffCurrencyOption = { code: 'USD', label: 'US Dollar (USD)', decimalPlaces: 2 };
const EUR: PayoffCurrencyOption = { code: 'EUR', label: 'Euro (EUR)', decimalPlaces: 2 };

const SCHEDULE: PayoffSchedule = {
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

describe('PayoffSchedulePreviewComponent', () => {
  let fixture: ComponentFixture<PayoffSchedulePreviewComponent>;
  let component: PayoffSchedulePreviewComponent;
  let api: SpyObj<{ calculate: (request: unknown) => unknown; listCurrencies: () => unknown }>;

  async function create(currencies: PayoffCurrencyOption[] = [USD, EUR]): Promise<void> {
    api = createSpyObj(['calculate', 'listCurrencies']);
    api.listCurrencies.mockReturnValue(of(currencies));
    api.calculate.mockReturnValue(of(SCHEDULE));

    await TestBed.configureTestingModule({
      imports: [PayoffSchedulePreviewComponent],
      providers: [
        ...provideTranslateTesting(),
        { provide: PAYOFF_SCHEDULE_PREVIEW_API, useValue: api },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PayoffSchedulePreviewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const element = () => fixture.nativeElement as HTMLElement;

  /** The minimum a calculation needs, filled straight onto the signals. */
  function fillValidTerms(): void {
    component.amount.set(250_000);
    component.currencyCode.set('USD');
    component.annualNominalInterestRate.set(12);
    component.startDate.set('2027-01-01');
    component.frequencyCount.set(1);
    component.termCount.set(12);
  }

  function sentRequest(): Record<string, unknown> {
    return api.calculate.mock.calls[0][0] as Record<string, unknown>;
  }

  it('preselects the currency when the organisation runs exactly one', async () => {
    await create([USD]);
    expect(component.currencyCode()).toBe('USD');
  });

  it('leaves the currency unset when there is more than one to choose from', async () => {
    await create([USD, EUR]);
    expect(component.currencyCode()).toBeNull();
  });

  describe('the two modes are mutually exclusive', () => {
    it('starts in term mode', async () => {
      await create();
      expect(component.mode()).toBe('term');
    });

    /**
     * The platform refuses both together with
     * `fixedPaymentAmount.cannot.also.be.provided.when.term.is.populated`. Clearing the field
     * that is leaving means a value the officer can no longer see cannot be sent.
     */
    it('clears the term when switching to fixed payment', async () => {
      await create();
      component.termCount.set(12);
      component.setMode('fixedPayment');
      expect(component.termCount()).toBeNull();
    });

    it('clears the fixed payment when switching back to term', async () => {
      await create();
      component.setMode('fixedPayment');
      component.fixedPaymentAmount.set(25_000);
      component.setMode('term');
      expect(component.fixedPaymentAmount()).toBeNull();
    });

    it('discards a previous result when the mode changes', async () => {
      await create();
      fillValidTerms();
      component.onCalculate();
      expect(component.schedule()).not.toBeNull();
      component.setMode('fixedPayment');
      expect(component.schedule()).toBeNull();
    });

    it('sends a term in term mode and a fixed payment in fixed mode', async () => {
      await create();
      fillValidTerms();
      component.onCalculate();
      expect(sentRequest()).toMatchObject({ termCount: 12, fixedPaymentAmount: undefined });

      api.calculate.mockClear();
      component.setMode('fixedPayment');
      component.fixedPaymentAmount.set(25_000);
      component.onCalculate();
      expect(sentRequest()).toMatchObject({ fixedPaymentAmount: 25_000, termCount: undefined });
    });
  });

  describe('term against frequency', () => {
    it.each([
      [12, 1, false],
      [12, 2, false],
      [12, 3, false],
      [5, 2, true],
      [7, 3, true],
    ])('term %i with frequency %i flags a problem: %s', async (term, frequency, expected) => {
      await create();
      component.termCount.set(term);
      component.frequencyCount.set(frequency);
      expect(component.termMultipleProblem()).toBe(expected);
    });

    it('stays quiet while either number is still empty', async () => {
      await create();
      component.frequencyCount.set(2);
      component.termCount.set(null);
      expect(component.termMultipleProblem()).toBe(false);
    });

    it('does not apply in fixed-payment mode, which has no term', async () => {
      await create();
      component.frequencyCount.set(2);
      component.termCount.set(5);
      component.setMode('fixedPayment');
      expect(component.termMultipleProblem()).toBe(false);
    });

    it('refuses to calculate while the term and frequency disagree', async () => {
      await create();
      fillValidTerms();
      component.frequencyCount.set(5);
      component.termCount.set(12);
      component.onCalculate();
      expect(api.calculate).not.toHaveBeenCalled();
    });

    it('shows the arithmetic the platform would not explain', async () => {
      await create();
      component.frequencyCount.set(5);
      component.termCount.set(12);
      fixture.detectChanges();
      expect(element().querySelector('[data-testid="payoff-term-multiple-error"]')).not.toBeNull();
    });
  });

  describe('calculating', () => {
    it('does not send an incomplete form', async () => {
      await create();
      component.amount.set(null);
      component.onCalculate();
      expect(api.calculate).not.toHaveBeenCalled();
    });

    it('passes the terms through to the adapter', async () => {
      await create();
      fillValidTerms();
      component.frequencyUnit.set('WEEKS');
      component.daysInMonthType.set(30);
      component.daysInYearType.set(360);
      component.decimalPlaces.set(3);
      component.onCalculate();
      expect(sentRequest()).toMatchObject({
        amount: 250_000,
        currencyCode: 'USD',
        annualNominalInterestRate: 12,
        startDate: '2027-01-01',
        frequencyUnit: 'WEEKS',
        frequencyCount: 1,
        daysInMonthType: 30,
        daysInYearType: 360,
        decimalPlaces: 3,
      });
    });

    it('renders the totals and one row per instalment', async () => {
      await create();
      fillValidTerms();
      component.onCalculate();
      fixture.detectChanges();
      expect(
        element().querySelector('[data-testid="payoff-total-instalments"]')?.textContent?.trim(),
      ).toBe('2');
      expect(
        element().querySelectorAll('[data-testid="payoff-instalments"] tbody tr'),
      ).toHaveLength(2);
    });

    it('always shows the caveat beside a result', async () => {
      await create();
      fillValidTerms();
      component.onCalculate();
      fixture.detectChanges();
      expect(element().querySelector('[data-testid="payoff-caveat"]')).not.toBeNull();
    });

    it('treats a zero rate as a real value rather than an omission', async () => {
      await create();
      fillValidTerms();
      component.annualNominalInterestRate.set(0);
      component.onCalculate();
      expect(sentRequest()['annualNominalInterestRate']).toBe(0);
    });
  });

  describe('when the platform refuses', () => {
    function fail(body: unknown): void {
      api.calculate.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 400, error: body })),
      );
    }

    /**
     * The envelope's own `defaultUserMessage` is only "Validation errors exist."; the sentence
     * worth reading is on the first entry of `errors`.
     */
    it('shows the specific message rather than the envelope', async () => {
      await create();
      fail({
        defaultUserMessage: 'Validation errors exist.',
        errors: [
          {
            defaultUserMessage:
              'The fixedPaymentAmount 10.00 does not cover the interest of 2547.95 due in installment 1',
          },
        ],
      });
      fillValidTerms();
      component.onCalculate();
      expect(component.error()).toContain('does not cover the interest');
    });

    it('falls back to the envelope message when there is no specific one', async () => {
      await create();
      fail({ defaultUserMessage: 'Something the platform said' });
      fillValidTerms();
      component.onCalculate();
      expect(component.error()).toBe('Something the platform said');
    });

    it('falls back to its own wording when the platform says nothing usable', async () => {
      await create();
      fail(null);
      fillValidTerms();
      component.onCalculate();
      expect(component.error()).toBe('PAYOFF_PREVIEW.CALCULATION_FAILED');
    });

    it('drops any previous result rather than leaving a stale schedule on screen', async () => {
      await create();
      fillValidTerms();
      component.onCalculate();
      expect(component.schedule()).not.toBeNull();
      fail({ defaultUserMessage: 'no' });
      component.onCalculate();
      expect(component.schedule()).toBeNull();
    });

    it('stops showing the calculating state', async () => {
      await create();
      fail({ defaultUserMessage: 'no' });
      fillValidTerms();
      component.onCalculate();
      expect(component.isCalculating()).toBe(false);
    });
  });

  it('clears the result and the terms on reset', async () => {
    await create();
    fillValidTerms();
    component.onCalculate();
    component.onReset();
    expect(component.schedule()).toBeNull();
    expect(component.amount()).toBeNull();
    expect(component.termCount()).toBeNull();
    expect(component.frequencyCount()).toBe(1);
    expect(component.frequencyUnit()).toBe('MONTHS');
  });
});
