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
  EXTERNAL_ASSET_OWNER_API,
  type AssetOwnerAttributeDefinition,
  type AssetOwnerLoanAttributes,
} from '../../../core/adapters';
import { createSpyObj, SpyObj } from '../../../testing/mocks';
import { provideTranslateTesting } from '../../../testing/i18n-testing';
import { provideIonicTesting } from '../../../testing/ionic-testing';
import { LoanAssetOwnerAttributesComponent } from './loan-asset-owner-attributes.component';

const DEFINITIONS: AssetOwnerAttributeDefinition[] = [
  {
    attributeKey: 'SETTLEMENT_MODEL',
    attributeValues: ['DEFAULT_SETTLEMENT', 'DELAYED_SETTLEMENT'],
    multiValue: false,
  },
  {
    attributeKey: 'EXCLUDED_TRANSACTION_TYPES',
    attributeValues: ['REPAYMENT', 'WRITEOFF'],
    multiValue: true,
  },
];

const ATTRIBUTES: AssetOwnerLoanAttributes = {
  attributes: [
    { attributeKey: 'SETTLEMENT_MODEL', attributeValue: 'DEFAULT_SETTLEMENT' },
    { attributeKey: 'EXCLUDED_TRANSACTION_TYPES', attributeValue: 'REPAYMENT,WRITEOFF' },
  ],
  hasLoanLevelCopy: false,
  copiedFromTransferId: 11,
  loanExternalId: 'ext-1',
};

const EMPTY: AssetOwnerLoanAttributes = {
  attributes: [],
  hasLoanLevelCopy: false,
  copiedFromTransferId: null,
  loanExternalId: null,
};

describe('LoanAssetOwnerAttributesComponent', () => {
  let fixture: ComponentFixture<LoanAssetOwnerAttributesComponent>;
  let component: LoanAssetOwnerAttributesComponent;
  let api: SpyObj<{
    getAttributeDefinitions: () => unknown;
    getLoanAttributes: (id: number) => unknown;
    updateLoanAttribute: (id: number, a: unknown) => unknown;
  }>;

  async function create(attributes: AssetOwnerLoanAttributes | 'error' = ATTRIBUTES) {
    api = createSpyObj(['getAttributeDefinitions', 'getLoanAttributes', 'updateLoanAttribute']);
    api.getAttributeDefinitions.mockReturnValue(of(DEFINITIONS));
    api.getLoanAttributes.mockReturnValue(
      attributes === 'error' ? throwError(() => new Error('nope')) : of(attributes),
    );
    api.updateLoanAttribute.mockReturnValue(of(undefined));

    await TestBed.configureTestingModule({
      imports: [LoanAssetOwnerAttributesComponent],
      providers: [
        ...provideTranslateTesting(),
        provideIonicTesting(),
        { provide: EXTERNAL_ASSET_OWNER_API, useValue: api },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LoanAssetOwnerAttributesComponent);
    fixture.componentRef.setInput('loanId', 7);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const element = () => fixture.nativeElement as HTMLElement;

  it('offers the platform’s accepted values rather than a free-text box', async () => {
    await create();
    const settlement = component.rows().find((r) => r.attributeKey === 'SETTLEMENT_MODEL');
    expect(settlement?.options.map((o) => o.value)).toEqual([
      'DEFAULT_SETTLEMENT',
      'DELAYED_SETTLEMENT',
    ]);
  });

  /**
   * A combination drawn from 51 transaction types needs a multi-select this application does not
   * have. Offering it as a single choice would silently replace the whole combination, so it is
   * shown and marked read-only instead.
   */
  it('does not offer a multi-valued attribute for edit', async () => {
    await create();
    const excluded = component.rows().find((r) => r.attributeKey === 'EXCLUDED_TRANSACTION_TYPES');
    expect(excluded?.editable).toBe(false);
    expect(element().textContent).toContain('ASSET_OWNER_ATTRIBUTES.NOT_EDITABLE_HERE');
  });

  it('does not offer an attribute the template does not describe', async () => {
    await create({
      ...ATTRIBUTES,
      attributes: [{ attributeKey: 'SOMETHING_NEW', attributeValue: 'X' }],
    });
    expect(component.rows()[0].editable).toBe(false);
  });

  it('says so when the loan has no attributes, rather than looking broken', async () => {
    await create(EMPTY);
    expect(element().querySelector('[data-testid="asset-owner-attributes-none"]')).not.toBeNull();
    expect(element().querySelector('[data-testid="asset-owner-attributes-error"]')).toBeNull();
  });

  it('shows a load failure as an error', async () => {
    await create('error');
    expect(element().querySelector('[data-testid="asset-owner-attributes-error"]')).not.toBeNull();
  });

  it('says the values still come from the product before any correction', async () => {
    await create();
    expect(element().textContent).toContain('ASSET_OWNER_ATTRIBUTES.FROM_PRODUCT');
  });

  it('says the values have been corrected on this loan once a copy exists', async () => {
    await create({ ...ATTRIBUTES, hasLoanLevelCopy: true });
    expect(element().textContent).toContain('ASSET_OWNER_ATTRIBUTES.FROM_LOAN');
  });

  describe('correcting a value', () => {
    const row = () => component.rows().find((r) => r.attributeKey === 'SETTLEMENT_MODEL')!;

    it('does nothing until the value actually changes', async () => {
      await create();
      expect(component.isChanged(row())).toBe(false);
      component.onPick('SETTLEMENT_MODEL', 'DEFAULT_SETTLEMENT');
      expect(component.isChanged(row())).toBe(false);
      component.onPick('SETTLEMENT_MODEL', 'DELAYED_SETTLEMENT');
      expect(component.isChanged(row())).toBe(true);
    });

    it('sends only the attribute that changed', async () => {
      await create();
      component.onPick('SETTLEMENT_MODEL', 'DELAYED_SETTLEMENT');
      component.onSave(row());
      expect(api.updateLoanAttribute).toHaveBeenCalledWith(7, {
        attributeKey: 'SETTLEMENT_MODEL',
        attributeValue: 'DELAYED_SETTLEMENT',
      });
    });

    it('refuses to send an unchanged value', async () => {
      await create();
      component.onSave(row());
      expect(api.updateLoanAttribute).not.toHaveBeenCalled();
    });

    /** The correction is what creates the loan-level copy, so the origin line changes with it. */
    it('re-reads after saving rather than patching in place', async () => {
      await create();
      expect(api.getLoanAttributes).toHaveBeenCalledTimes(1);
      component.onPick('SETTLEMENT_MODEL', 'DELAYED_SETTLEMENT');
      component.onSave(row());
      expect(api.getLoanAttributes).toHaveBeenCalledTimes(2);
    });

    it('shows the platform’s own refusal', async () => {
      await create();
      api.updateLoanAttribute.mockReturnValue(
        throwError(
          () =>
            new HttpErrorResponse({
              status: 403,
              error: {
                errors: [
                  {
                    defaultUserMessage: 'The given attribute key or attribute value is not valid.',
                  },
                ],
              },
            }),
        ),
      );
      component.onPick('SETTLEMENT_MODEL', 'DELAYED_SETTLEMENT');
      component.onSave(row());
      expect(component.saveError()).toContain('is not valid');
      expect(component.savingKey()).toBeNull();
    });
  });
});
