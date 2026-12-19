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

import { InjectionToken, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import { FineractPayoffSchedulePreviewApi } from './fineract-payoff-schedule-preview.api';

/**
 * The unit a payoff preview's frequency and term are expressed in.
 *
 * The platform takes both as single-unit ISO-8601 periods (`P1M`, `P2W`, `P14D`) and requires the
 * term to use the frequency's unit. Carrying the unit and the count apart rather than as a string
 * keeps that rule checkable in the application instead of leaving it to be discovered from a 400.
 */
export type PayoffFrequencyUnit = 'MONTHS' | 'WEEKS' | 'DAYS';

/**
 * What to quote.
 *
 * Exactly one of {@link termCount} and {@link fixedPaymentAmount} must be set: with a term the
 * platform solves for the payment, with a fixed payment it solves for the number of periods.
 */
export interface PayoffScheduleRequest {
  readonly amount: number;
  readonly annualNominalInterestRate: number;
  readonly currencyCode: string;
  /** ISO `yyyy-MM-dd`. Converted to the platform's own date format by the implementation. */
  readonly startDate: string;
  readonly frequencyUnit: PayoffFrequencyUnit;
  readonly frequencyCount: number;
  /** In {@link frequencyUnit}, and an exact multiple of {@link frequencyCount}. */
  readonly termCount?: number;
  readonly fixedPaymentAmount?: number;
  /** 1 (actual) or 30. The platform defaults to actual. */
  readonly daysInMonthType?: number;
  /** 1 (actual), 360, 364 or 365. The platform defaults to actual. */
  readonly daysInYearType?: number;
  /** 0 to 6. The platform defaults to the currency's own scale. */
  readonly decimalPlaces?: number;
}

/** One period of a quoted schedule. */
export interface PayoffInstallment {
  readonly installmentNumber: number;
  readonly fromDate: string | null;
  readonly dueDate: string | null;
  readonly principalDue: number;
  readonly interestDue: number;
  readonly totalDue: number;
  readonly outstandingPrincipalBalance: number;
}

/** A quoted schedule. */
export interface PayoffSchedule {
  readonly installments: readonly PayoffInstallment[];
  readonly numberOfInstallments: number;
  readonly totalPrincipal: number;
  readonly totalInterest: number;
  readonly totalRepayment: number;
  readonly currencyCode: string;
  /** The echoed term, or null. The platform omits it in fixed-payment mode. */
  readonly term: string | null;
}

/** A currency the organisation has switched on. */
export interface PayoffCurrencyOption {
  readonly code: string;
  readonly label: string;
  readonly decimalPlaces: number | null;
}

/**
 * Application contract for `POST /v1/payoff-schedule-preview`.
 *
 * A pure calculation: it reads nothing and writes nothing, so it needs no entity context and
 * leaves no trace. The platform asks only for the `LOAN` read permission.
 *
 * Due dates come back unadjusted for holidays and non-working days, which is why callers must
 * present the result as a quotation rather than as a loan schedule.
 */
export interface PayoffSchedulePreviewApi {
  calculate(request: PayoffScheduleRequest): Observable<PayoffSchedule>;

  /**
   * The organisation's enabled currencies, for the screen's currency field.
   *
   * On this port rather than one of its own because `currencyCode` is only optional when the
   * organisation has exactly one currency, so the field and the calculation are the same
   * decision. A currency port shared across screens would be the right shape if a second caller
   * ever needs one.
   */
  listCurrencies(): Observable<readonly PayoffCurrencyOption[]>;
}

export const PAYOFF_SCHEDULE_PREVIEW_API = new InjectionToken<PayoffSchedulePreviewApi>(
  'PAYOFF_SCHEDULE_PREVIEW_API',
  {
    providedIn: 'root',
    factory: () => inject(FineractPayoffSchedulePreviewApi),
  },
);

/** The single-letter ISO-8601 designator for each unit the platform accepts. */
const UNIT_DESIGNATOR: Readonly<Record<PayoffFrequencyUnit, string>> = {
  MONTHS: 'M',
  WEEKS: 'W',
  DAYS: 'D',
};

/**
 * Builds the single-unit ISO-8601 period the platform expects, for example `P1M` or `P2W`.
 *
 * Exported because the component validates the term against the frequency before sending, and
 * both sides have to agree on the encoding for that check to mean anything.
 */
export function isoPeriod(unit: PayoffFrequencyUnit, count: number): string {
  return `P${count}${UNIT_DESIGNATOR[unit]}`;
}
