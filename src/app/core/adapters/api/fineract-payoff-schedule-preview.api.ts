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

import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs/operators';
import type { Observable } from 'rxjs';

import { CurrencyService, PayoffSchedulePreviewService } from '../../../api';
import type {
  CurrencyConfigurationData,
  PostPayoffSchedulePreviewInstallment,
  PostPayoffSchedulePreviewRequest,
  PostPayoffSchedulePreviewResponse,
} from '../../../api';
import { skipErrorToast } from '../../http/http-context';
import {
  FINERACT_DATE_FORMAT,
  FINERACT_LOCALE,
  formatDateToFineract,
} from '../../utils/date-formatter';
import { isoPeriod } from './payoff-schedule-preview.api';
import type {
  PayoffCurrencyOption,
  PayoffInstallment,
  PayoffSchedule,
  PayoffScheduleRequest,
  PayoffSchedulePreviewApi,
} from './payoff-schedule-preview.api';

/**
 * {@link PayoffSchedulePreviewApi} over the generated OpenAPI client.
 *
 * One of the few places allowed to import `src/app/api` — see ADR 0006 and the `files` override
 * in `eslint.config.js`.
 *
 * Only `DECLINING_BALANCE` is sent because it is the only method the endpoint supports. It is
 * sent explicitly rather than left to default so that the request says what it means, and so a
 * future second method shows up here as a compile-time decision rather than a silent change of
 * behaviour.
 */
const INTEREST_METHOD = 'DECLINING_BALANCE';

@Injectable({ providedIn: 'root' })
export class FineractPayoffSchedulePreviewApi implements PayoffSchedulePreviewApi {
  private readonly preview = inject(PayoffSchedulePreviewService);
  private readonly currencies = inject(CurrencyService);

  listCurrencies(): Observable<readonly PayoffCurrencyOption[]> {
    return this.currencies
      .getCurrencies()
      .pipe(map((configuration) => toCurrencyOptions(configuration)));
  }

  calculate(request: PayoffScheduleRequest): Observable<PayoffSchedule> {
    const body: PostPayoffSchedulePreviewRequest = {
      amount: request.amount,
      annualNominalInterestRate: request.annualNominalInterestRate,
      currencyCode: request.currencyCode,
      interestMethod: INTEREST_METHOD,
      frequency: isoPeriod(request.frequencyUnit, request.frequencyCount),
      startDate: formatDateToFineract(request.startDate),
      dateFormat: FINERACT_DATE_FORMAT,
      locale: FINERACT_LOCALE,
    };

    // Exactly one of the two. Sending both is a 400, and sending neither is a 400, so the
    // decision is made here rather than leaving an undefined key in the payload to be argued
    // about at the other end.
    if (request.termCount !== undefined) {
      body.term = isoPeriod(request.frequencyUnit, request.termCount);
    } else if (request.fixedPaymentAmount !== undefined) {
      body.fixedPaymentAmount = request.fixedPaymentAmount;
    }

    if (request.daysInMonthType !== undefined) {
      body.daysInMonthType = request.daysInMonthType;
    }
    if (request.daysInYearType !== undefined) {
      body.daysInYearType = request.daysInYearType;
    }
    if (request.decimalPlaces !== undefined) {
      body.decimalPlaces = request.decimalPlaces;
    }

    return this.preview
      .postPayoffSchedulePreview(body, 'body', false, {
        // The screen renders the platform's refusal beside the field that caused it. A toast as
        // well would say the same thing twice and then take it away again.
        context: skipErrorToast(),
      })
      .pipe(map((response) => toSchedule(response)));
  }
}

/**
 * `selectedCurrencyOptions` is the organisation's enabled set. `currencyOptions` is every
 * currency Fineract knows, which is not what a quotation should offer.
 */
function toCurrencyOptions(
  configuration: CurrencyConfigurationData | null,
): readonly PayoffCurrencyOption[] {
  return (configuration?.selectedCurrencyOptions ?? []).flatMap((currency) =>
    currency.code
      ? [
          {
            code: currency.code,
            label: currency.displayLabel ?? currency.name ?? currency.code,
            decimalPlaces: currency.decimalPlaces ?? null,
          },
        ]
      : [],
  );
}

function toSchedule(response: PostPayoffSchedulePreviewResponse | null): PayoffSchedule {
  const r = response ?? {};
  return {
    installments: (r.installments ?? []).map(toInstallment),
    numberOfInstallments: r.numberOfInstallments ?? 0,
    totalPrincipal: r.totalPrincipal ?? 0,
    totalInterest: r.totalInterest ?? 0,
    totalRepayment: r.totalRepayment ?? 0,
    currencyCode: r.currencyCode ?? '',
    term: r.term ?? null,
  };
}

function toInstallment(installment: PostPayoffSchedulePreviewInstallment): PayoffInstallment {
  return {
    installmentNumber: installment.installmentNumber ?? 0,
    fromDate: installment.fromDate ?? null,
    dueDate: installment.dueDate ?? null,
    principalDue: installment.principalDue ?? 0,
    interestDue: installment.interestDue ?? 0,
    totalDue: installment.totalDue ?? 0,
    outstandingPrincipalBalance: installment.outstandingPrincipalBalance ?? 0,
  };
}
