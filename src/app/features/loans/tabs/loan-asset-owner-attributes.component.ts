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

import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';

import {
  EXTERNAL_ASSET_OWNER_API,
  I18N,
  type AssetOwnerAttributeDefinition,
  type AssetOwnerLoanAttributes,
  TranslatePipe,
} from '../../../core/adapters';
import { ButtonComponent } from '../../../ui/button/button.component';
import { SpinnerComponent } from '../../../ui/spinner/spinner.component';
import {
  SelectFieldComponent,
  type SelectFieldOption,
} from '../../../ui/select-field/select-field.component';

/** One attribute as the screen needs it: the value, and what may replace it. */
interface AttributeRow {
  readonly attributeKey: string;
  readonly attributeValue: string;
  readonly options: readonly SelectFieldOption[];
  /** Multi-valued attributes are shown but not editable here; see the component docs. */
  readonly editable: boolean;
}

/**
 * The external asset owner attributes carried by one loan, and a way to correct them.
 *
 * An attribute is written against the loan *product* and copied onto the loan when a transfer is
 * made, so what is shown here may be the product's values or the loan's own corrected copy.
 * `hasLoanLevelCopy` says which, and it is worth showing: correcting an attribute is what
 * creates the copy, and before that the loan simply inherits.
 *
 * ## The vocabulary comes from the platform
 *
 * Keys and values are a closed set. Correcting one to anything outside it is refused with
 * `externalAssetOwnerLoanProductAttribute.invalidSettlementAttribute`, measured against a
 * running Fineract, so the values are offered as a choice read from
 * `GET /external-asset-owners/loan-product/template` rather than typed. Hard-coding the four
 * keys the platform has today would go stale the first time it gains a fifth.
 *
 * ## What is deliberately read-only
 *
 * `EXCLUDED_TRANSACTION_TYPES` is `multiValue`, a combination drawn from 51 transaction types.
 * That needs a multi-select this application does not have yet, so it is shown with its current
 * value and marked as not editable here, rather than offered as a single choice that would
 * silently replace the whole combination.
 */
@Component({
  selector: 'app-loan-asset-owner-attributes',
  standalone: true,
  imports: [FormsModule, TranslatePipe, ButtonComponent, SpinnerComponent, SelectFieldComponent],
  template: `
    <section class="attributes" data-testid="asset-owner-attributes">
      <h3>{{ 'ASSET_OWNER_ATTRIBUTES.TITLE' | appTranslate }}</h3>

      @if (isLoading()) {
        <app-spinner></app-spinner>
      } @else if (hasError()) {
        <p class="error" role="alert" data-testid="asset-owner-attributes-error">
          {{ 'ASSET_OWNER_ATTRIBUTES.LOAD_ERROR' | appTranslate }}
        </p>
      } @else if (rows().length === 0) {
        <p class="muted" data-testid="asset-owner-attributes-none">
          {{ 'ASSET_OWNER_ATTRIBUTES.NONE' | appTranslate }}
        </p>
      } @else {
        <p class="muted" data-testid="asset-owner-attributes-origin">
          {{
            (attributes()?.hasLoanLevelCopy
              ? 'ASSET_OWNER_ATTRIBUTES.FROM_LOAN'
              : 'ASSET_OWNER_ATTRIBUTES.FROM_PRODUCT'
            ) | appTranslate
          }}
        </p>

        @for (row of rows(); track row.attributeKey) {
          <div class="row" [attr.data-testid]="'asset-owner-attribute-' + row.attributeKey">
            @if (row.editable) {
              <app-select-field
                [label]="row.attributeKey"
                [name]="row.attributeKey"
                [testId]="'asset-owner-value-' + row.attributeKey"
                [options]="row.options"
                [ngModel]="edited()[row.attributeKey] ?? row.attributeValue"
                (ngModelChange)="onPick(row.attributeKey, $event)"
              ></app-select-field>
              <app-button
                type="button"
                size="small"
                [attr.data-testid]="'asset-owner-save-' + row.attributeKey"
                [label]="'COMMON.SAVE' | appTranslate"
                [disabled]="!isChanged(row) || savingKey() !== null"
                (click)="onSave(row)"
              ></app-button>
            } @else {
              <div class="readonly">
                <span class="k">{{ row.attributeKey }}</span>
                <span class="v">{{ row.attributeValue }}</span>
                <span class="note">{{
                  'ASSET_OWNER_ATTRIBUTES.NOT_EDITABLE_HERE' | appTranslate
                }}</span>
              </div>
            }
          </div>
        }

        @if (saveError()) {
          <p class="error" role="alert" aria-live="polite" data-testid="asset-owner-save-error">
            {{ saveError() }}
          </p>
        }
      }
    </section>
  `,
  styles: [
    `
      .attributes {
        margin-top: var(--space-5);
      }
      .row {
        display: flex;
        align-items: flex-end;
        gap: var(--space-3);
        margin-bottom: var(--space-3);
        flex-wrap: wrap;
      }
      .row app-select-field {
        flex: 1 1 260px;
      }
      .readonly {
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
      }
      .readonly .k {
        font-size: 0.75rem;
        color: var(--text-muted);
      }
      .readonly .v {
        font-weight: 600;
        overflow-wrap: anywhere;
      }
      .note,
      .muted {
        color: var(--text-muted);
        font-size: 0.8125rem;
      }
      .error {
        color: var(--error-color);
      }
    `,
  ],
})
export class LoanAssetOwnerAttributesComponent implements OnInit {
  readonly loanId = input.required<number>();

  private readonly api = inject(EXTERNAL_ASSET_OWNER_API);
  private readonly i18n = inject(I18N);

  readonly attributes = signal<AssetOwnerLoanAttributes | null>(null);
  readonly definitions = signal<readonly AssetOwnerAttributeDefinition[]>([]);
  readonly isLoading = signal(false);
  readonly hasError = signal(false);
  readonly savingKey = signal<string | null>(null);
  readonly saveError = signal<string | null>(null);
  readonly edited = signal<Record<string, string>>({});

  readonly rows = computed<readonly AttributeRow[]>(() => {
    const byKey = new Map(this.definitions().map((d) => [d.attributeKey, d]));
    return (this.attributes()?.attributes ?? []).map((attribute) => {
      const definition = byKey.get(attribute.attributeKey);
      return {
        attributeKey: attribute.attributeKey,
        attributeValue: attribute.attributeValue,
        options: (definition?.attributeValues ?? []).map((value) => ({ value, label: value })),
        // An attribute the template does not describe is shown but not offered for edit: with
        // no accepted values to pick from, any correction would be a guess the platform refuses.
        editable: definition !== undefined && !definition.multiValue,
      };
    });
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.saveError.set(null);
    forkJoin({
      definitions: this.api.getAttributeDefinitions(),
      attributes: this.api.getLoanAttributes(this.loanId()),
    }).subscribe({
      next: ({ definitions, attributes }) => {
        this.definitions.set(definitions);
        this.attributes.set(attributes);
        this.edited.set({});
        this.hasError.set(false);
        this.isLoading.set(false);
      },
      error: () => {
        this.hasError.set(true);
        this.isLoading.set(false);
      },
    });
  }

  isChanged(row: AttributeRow): boolean {
    const picked = this.edited()[row.attributeKey];
    return picked !== undefined && picked !== row.attributeValue;
  }

  onPick(attributeKey: string, value: string): void {
    this.edited.update((current) => ({ ...current, [attributeKey]: value }));
    this.saveError.set(null);
  }

  onSave(row: AttributeRow): void {
    if (!this.isChanged(row) || this.savingKey() !== null) {
      return;
    }
    const attributeValue = this.edited()[row.attributeKey];
    this.savingKey.set(row.attributeKey);
    this.saveError.set(null);
    this.api
      .updateLoanAttribute(this.loanId(), { attributeKey: row.attributeKey, attributeValue })
      .subscribe({
        next: () => {
          this.savingKey.set(null);
          // Re-read rather than patch in place: the correction creates the loan-level copy, so
          // `hasLoanLevelCopy` and the origin line above it change with the first save.
          this.load();
        },
        error: (failure: unknown) => {
          this.savingKey.set(null);
          this.saveError.set(this.describeFailure(failure));
        },
      });
  }

  /** The platform's own sentence where it has one. */
  private describeFailure(failure: unknown): string {
    const body = failure instanceof HttpErrorResponse ? failure.error : null;
    const envelope = body as
      | { errors?: { defaultUserMessage?: string }[]; defaultUserMessage?: string }
      | null
      | undefined;
    return (
      envelope?.errors?.[0]?.defaultUserMessage ??
      envelope?.defaultUserMessage ??
      this.i18n.translate('ASSET_OWNER_ATTRIBUTES.SAVE_ERROR')
    );
  }
}
