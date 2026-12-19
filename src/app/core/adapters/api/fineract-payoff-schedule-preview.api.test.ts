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

import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { vi } from 'vitest';

import { CurrencyService, PayoffSchedulePreviewService } from '../../../api';
import { FineractPayoffSchedulePreviewApi } from './fineract-payoff-schedule-preview.api';
import { SKIP_ERROR_TOAST } from '../../http/http-context';
import type { PayoffSchedule, PayoffScheduleRequest } from './payoff-schedule-preview.api';

const BASE: PayoffScheduleRequest = {
  amount: 250_000,
  annualNominalInterestRate: 12,
  currencyCode: 'USD',
  startDate: '2027-01-01',
  frequencyUnit: 'MONTHS',
  frequencyCount: 1,
  termCount: 12,
};

describe('FineractPayoffSchedulePreviewApi', () => {
  let previewMock: { postPayoffSchedulePreview: ReturnType<typeof vi.fn> };
  let currencyMock: { getCurrencies: ReturnType<typeof vi.fn> };
  let api: FineractPayoffSchedulePreviewApi;

  beforeEach(() => {
    previewMock = { postPayoffSchedulePreview: vi.fn().mockReturnValue(of({})) };
    currencyMock = { getCurrencies: vi.fn().mockReturnValue(of({})) };
    TestBed.configureTestingModule({
      providers: [
        { provide: PayoffSchedulePreviewService, useValue: previewMock },
        { provide: CurrencyService, useValue: currencyMock },
      ],
    });
    api = TestBed.inject(FineractPayoffSchedulePreviewApi);
  });

  function sentBody(): Record<string, unknown> {
    return previewMock.postPayoffSchedulePreview.mock.calls[0][0] as Record<string, unknown>;
  }

  describe('calculate', () => {
    it('sends the frequency and term as single-unit ISO-8601 periods', () => {
      api.calculate({ ...BASE, frequencyCount: 2, termCount: 12 }).subscribe();
      expect(sentBody()).toMatchObject({ frequency: 'P2M', term: 'P12M' });
    });

    it.each([
      ['MONTHS', 'P1M'],
      ['WEEKS', 'P1W'],
      ['DAYS', 'P1D'],
    ] as const)('encodes %s as %s', (unit, expected) => {
      api.calculate({ ...BASE, frequencyUnit: unit, termCount: undefined }).subscribe();
      expect(sentBody()['frequency']).toBe(expected);
    });

    it('sends the start date in the format the platform parses, with its locale', () => {
      api.calculate(BASE).subscribe();
      expect(sentBody()).toMatchObject({
        startDate: '01 January 2027',
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
      });
    });

    /**
     * Sending both is `fixedPaymentAmount.cannot.also.be.provided.when.term.is.populated` and
     * sending neither is `term.or.fixedPaymentAmount.required`, both measured against a running
     * Fineract. The adapter picks one so neither refusal can be reached from the screen.
     */
    it('sends term and not fixedPaymentAmount when a term is given', () => {
      api.calculate({ ...BASE, termCount: 12, fixedPaymentAmount: 25_000 }).subscribe();
      expect(sentBody()).toMatchObject({ term: 'P12M' });
      expect(sentBody()['fixedPaymentAmount']).toBeUndefined();
    });

    it('sends fixedPaymentAmount and not term when no term is given', () => {
      api.calculate({ ...BASE, termCount: undefined, fixedPaymentAmount: 25_000 }).subscribe();
      expect(sentBody()).toMatchObject({ fixedPaymentAmount: 25_000 });
      expect(sentBody()['term']).toBeUndefined();
    });

    it('states the interest method rather than relying on the default', () => {
      api.calculate(BASE).subscribe();
      expect(sentBody()['interestMethod']).toBe('DECLINING_BALANCE');
    });

    it('omits the optional day-count and rounding fields when they are not set', () => {
      api.calculate(BASE).subscribe();
      const body = sentBody();
      expect('daysInMonthType' in body).toBe(false);
      expect('daysInYearType' in body).toBe(false);
      expect('decimalPlaces' in body).toBe(false);
    });

    it('sends the day-count and rounding fields when they are set', () => {
      api
        .calculate({ ...BASE, daysInMonthType: 30, daysInYearType: 360, decimalPlaces: 3 })
        .subscribe();
      expect(sentBody()).toMatchObject({
        daysInMonthType: 30,
        daysInYearType: 360,
        decimalPlaces: 3,
      });
    });

    it('suppresses the error toast so the screen can render the refusal inline', () => {
      api.calculate(BASE).subscribe();
      const options = previewMock.postPayoffSchedulePreview.mock.calls[0][3] as {
        context: { get: (token: typeof SKIP_ERROR_TOAST) => boolean };
      };
      expect(options.context.get(SKIP_ERROR_TOAST)).toBe(true);
    });

    it('maps the response onto the application shape', () => {
      previewMock.postPayoffSchedulePreview.mockReturnValue(
        of({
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
          ],
        }),
      );
      let schedule: unknown;
      api.calculate(BASE).subscribe((result) => (schedule = result));
      expect(schedule).toEqual({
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
        ],
      });
    });

    /** The platform omits `term` in fixed-payment mode, and an empty body is still a schedule. */
    it('answers zeroed totals and no instalments for an empty response', () => {
      previewMock.postPayoffSchedulePreview.mockReturnValue(of({}));
      let schedule: PayoffSchedule | undefined;
      api.calculate(BASE).subscribe((result) => (schedule = result));
      expect(schedule?.installments).toEqual([]);
      expect(schedule?.term).toBeNull();
    });
  });

  describe('listCurrencies', () => {
    it('offers the organisation’s enabled currencies, not every currency Fineract knows', () => {
      currencyMock.getCurrencies.mockReturnValue(
        of({
          selectedCurrencyOptions: [
            { code: 'USD', displayLabel: 'US Dollar (USD)', decimalPlaces: 2 },
          ],
          currencyOptions: [{ code: 'XOF', displayLabel: 'CFA Franc' }],
        }),
      );
      let options: unknown;
      api.listCurrencies().subscribe((result) => (options = result));
      expect(options).toEqual([{ code: 'USD', label: 'US Dollar (USD)', decimalPlaces: 2 }]);
    });

    it('falls back to the name and then the code for a currency with no display label', () => {
      currencyMock.getCurrencies.mockReturnValue(
        of({
          selectedCurrencyOptions: [{ code: 'EUR', name: 'Euro' }, { code: 'GBP' }],
        }),
      );
      let options: { label: string }[] = [];
      api.listCurrencies().subscribe((result) => (options = [...result]));
      expect(options.map((option) => option.label)).toEqual(['Euro', 'GBP']);
    });

    it('drops a currency with no code rather than offering a blank option', () => {
      currencyMock.getCurrencies.mockReturnValue(
        of({ selectedCurrencyOptions: [{ displayLabel: 'Nameless' }] }),
      );
      let options: unknown[] = [];
      api.listCurrencies().subscribe((result) => (options = [...result]));
      expect(options).toEqual([]);
    });
  });
});
