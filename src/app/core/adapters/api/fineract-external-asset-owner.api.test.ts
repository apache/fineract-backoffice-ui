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

import {
  ExternalAssetOwnerLoanProductAttributesService,
  ExternalAssetOwnersService,
} from '../../../api';
import { FineractExternalAssetOwnerApi } from './fineract-external-asset-owner.api';

describe('FineractExternalAssetOwnerApi', () => {
  let ownersMock: {
    getExternalAssetOwnersLoansLoanIdAttributes: ReturnType<typeof vi.fn>;
    putExternalAssetOwnersLoansLoanIdAttributes: ReturnType<typeof vi.fn>;
  };
  let productMock: { getExternalAssetOwnersLoanProductTemplate: ReturnType<typeof vi.fn> };
  let api: FineractExternalAssetOwnerApi;

  beforeEach(() => {
    ownersMock = {
      getExternalAssetOwnersLoansLoanIdAttributes: vi.fn().mockReturnValue(of({})),
      putExternalAssetOwnersLoansLoanIdAttributes: vi.fn().mockReturnValue(of({})),
    };
    productMock = { getExternalAssetOwnersLoanProductTemplate: vi.fn().mockReturnValue(of([])) };
    TestBed.configureTestingModule({
      providers: [
        { provide: ExternalAssetOwnersService, useValue: ownersMock },
        { provide: ExternalAssetOwnerLoanProductAttributesService, useValue: productMock },
      ],
    });
    api = TestBed.inject(FineractExternalAssetOwnerApi);
  });

  describe('getAttributeDefinitions', () => {
    it('carries the accepted values and the multi-value flag through', () => {
      productMock.getExternalAssetOwnersLoanProductTemplate.mockReturnValue(
        of([
          { attributeKey: 'SETTLEMENT_MODEL', attributeValues: ['DEFAULT_SETTLEMENT'] },
          {
            attributeKey: 'EXCLUDED_TRANSACTION_TYPES',
            attributeValues: ['REPAYMENT'],
            multiValue: true,
          },
        ]),
      );
      let definitions: unknown;
      api.getAttributeDefinitions().subscribe((result) => (definitions = result));
      expect(definitions).toEqual([
        {
          attributeKey: 'SETTLEMENT_MODEL',
          attributeValues: ['DEFAULT_SETTLEMENT'],
          multiValue: false,
        },
        {
          attributeKey: 'EXCLUDED_TRANSACTION_TYPES',
          attributeValues: ['REPAYMENT'],
          multiValue: true,
        },
      ]);
    });

    it('drops a definition with no key rather than offering a blank one', () => {
      productMock.getExternalAssetOwnersLoanProductTemplate.mockReturnValue(
        of([{ attributeValues: ['X'] }]),
      );
      let definitions: unknown[] = [];
      api.getAttributeDefinitions().subscribe((result) => (definitions = [...result]));
      expect(definitions).toEqual([]);
    });
  });

  describe('getLoanAttributes', () => {
    /**
     * Measured against a running Fineract: a loan that has never been transferred answers 200
     * with `{"loanId":1,"hasLoanLevelCopy":false,"attributes":[]}`, not a 404. An empty list is
     * therefore a real answer, and the screen must say "none" rather than "failed".
     */
    it('reads an empty set as an answer, not a failure', () => {
      ownersMock.getExternalAssetOwnersLoansLoanIdAttributes.mockReturnValue(
        of({ loanId: 1, hasLoanLevelCopy: false, attributes: [] }),
      );
      let result: { attributes: readonly unknown[]; hasLoanLevelCopy: boolean } | undefined;
      api.getLoanAttributes(1).subscribe((r) => (result = r));
      expect(result?.attributes).toEqual([]);
      expect(result?.hasLoanLevelCopy).toBe(false);
    });

    it('maps the attributes and where they came from', () => {
      ownersMock.getExternalAssetOwnersLoansLoanIdAttributes.mockReturnValue(
        of({
          hasLoanLevelCopy: true,
          copiedFromTransferId: 42,
          loanExternalId: 'ext-1',
          attributes: [{ attributeKey: 'SETTLEMENT_MODEL', attributeValue: 'DELAYED_SETTLEMENT' }],
        }),
      );
      let result: unknown;
      api.getLoanAttributes(7).subscribe((r) => (result = r));
      expect(result).toEqual({
        attributes: [{ attributeKey: 'SETTLEMENT_MODEL', attributeValue: 'DELAYED_SETTLEMENT' }],
        hasLoanLevelCopy: true,
        copiedFromTransferId: 42,
        loanExternalId: 'ext-1',
      });
    });

    it('defaults a missing value to empty rather than dropping the key', () => {
      ownersMock.getExternalAssetOwnersLoansLoanIdAttributes.mockReturnValue(
        of({ attributes: [{ attributeKey: 'SETTLEMENT_MODEL' }] }),
      );
      let result: { attributes: { attributeValue: string }[] } | undefined;
      api.getLoanAttributes(7).subscribe((r) => (result = r as never));
      expect(result?.attributes[0].attributeValue).toBe('');
    });
  });

  describe('updateLoanAttribute', () => {
    it('sends one key and value against the loan', () => {
      api
        .updateLoanAttribute(9, {
          attributeKey: 'SETTLEMENT_MODEL',
          attributeValue: 'DELAYED_SETTLEMENT',
        })
        .subscribe();
      expect(ownersMock.putExternalAssetOwnersLoansLoanIdAttributes).toHaveBeenCalledWith(9, {
        attributeKey: 'SETTLEMENT_MODEL',
        attributeValue: 'DELAYED_SETTLEMENT',
      });
    });
  });
});
