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

import { Component, forwardRef, input, signal } from '@angular/core';
import { NG_VALUE_ACCESSOR, type ControlValueAccessor } from '@angular/forms';
import { IonItem, IonNote, IonSelect, IonSelectOption } from '@ionic/angular/standalone';

import { TranslatePipe } from '../../core/adapters';
import { NativeControlAriaDirective } from '../native-control-aria/native-control-aria.directive';

let nextId = 0;

/** What the value of a {@link SelectFieldComponent} option may be. */
export type SelectFieldValue = string | number | null;

/** One option. `label` is literal text; use {@link SelectFieldComponent.labelsAreKeys} for keys. */
export interface SelectFieldOption {
  readonly value: Exclude<SelectFieldValue, null>;
  readonly label: string;
}

/**
 * One labelled select, for a short and known option list.
 *
 * Reach for `app-searchable-select` instead once the list is long or data-driven enough that a
 * user would want to type at it. This is the plain case: a handful of fixed choices, where a
 * search box is noise.
 *
 * Exists for the same reason as `app-number-field`: `app-form-field` projects its control, so a
 * feature using it has to import `IonSelect` itself, and ADR 0005 keeps that import inside
 * `src/app/ui`. Being a `ControlValueAccessor` also means the label is a real element the
 * control names, rather than a node relocated into a slot (#287). `ion-select` does not forward
 * `aria-labelledby` to the button in its shadow root, so {@link NativeControlAriaDirective} makes
 * that connection, and the one to the error.
 */
@Component({
  selector: 'app-select-field',
  standalone: true,
  imports: [
    TranslatePipe,
    IonItem,
    IonNote,
    IonSelect,
    IonSelectOption,
    NativeControlAriaDirective,
  ],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SelectFieldComponent),
      multi: true,
    },
  ],
  template: `
    <div class="field">
      <ion-item fill="outline">
        <span class="field-label" [id]="labelId">
          <span>{{ label() | appTranslate }}</span>
          @if (required()) {
            <span class="required-marker" aria-hidden="true">*</span>
          }
        </span>
        <ion-select
          appNativeControlAria
          interface="popover"
          [attr.aria-labelledby]="labelId"
          [attr.aria-describedby]="messageId"
          [invalid]="showError()"
          [attr.data-testid]="testId() || null"
          [value]="value()"
          [disabled]="disabled()"
          [placeholder]="placeholder()"
          (ionChange)="onPicked($event)"
          (ionBlur)="onBlur()"
        >
          @for (option of options(); track option.value) {
            <ion-select-option [value]="option.value">{{
              labelsAreKeys() ? (option.label | appTranslate) : option.label
            }}</ion-select-option>
          }
        </ion-select>
      </ion-item>
      <div [id]="messageId">
        @if (showError()) {
          <ion-note
            color="danger"
            class="field-error"
            role="alert"
            [attr.data-testid]="errorTestId()"
            >{{ errorKey() | appTranslate }}
          </ion-note>
        }
      </div>
    </div>
  `,
  styles: [
    `
      .field {
        display: block;
      }
      .field-label {
        display: block;
        font-size: 0.75rem;
        color: var(--ion-color-medium-shade, #808289);
        margin-bottom: 4px;
      }
      .required-marker {
        color: var(--ion-color-danger, #eb445a);
        margin-inline-start: 2px;
      }
      .field-error {
        display: block;
        padding-inline-start: 4px;
        font-size: 0.8125rem;
      }
    `,
  ],
})
export class SelectFieldComponent implements ControlValueAccessor {
  /** Translation key for the label. */
  readonly label = input.required<string>();
  readonly options = input.required<readonly SelectFieldOption[]>();
  readonly required = input(false);
  /** Whether each option's `label` is a translation key rather than literal text. */
  readonly labelsAreKeys = input(false);
  readonly testId = input('');
  readonly placeholder = input('');
  readonly showError = input<boolean | null>(false);
  readonly errorKey = input('COMMON.REQUIRED');
  readonly errorTestId = input<string | null>(null);

  private readonly instance = nextId++;
  /** Stable per instance, so the label can be referenced by id. */
  protected readonly labelId = `app-select-field-label-${this.instance}`;
  /** Holds the error. Always rendered, so the control's reference to it never dangles. */
  protected readonly messageId = `app-select-field-message-${this.instance}`;

  protected readonly value = signal<SelectFieldValue>(null);
  protected readonly disabled = signal(false);

  private onChangeFn: (value: SelectFieldValue) => void = () => undefined;
  private onTouchedFn: () => void = () => undefined;

  writeValue(value: SelectFieldValue): void {
    this.value.set(value ?? null);
  }

  registerOnChange(fn: (value: SelectFieldValue) => void): void {
    this.onChangeFn = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouchedFn = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  protected onPicked(event: CustomEvent): void {
    if (this.disabled()) return;
    const next = (event.detail as { value?: SelectFieldValue }).value ?? null;
    this.value.set(next);
    this.onChangeFn(next);
    this.onTouchedFn();
  }

  protected onBlur(): void {
    this.onTouchedFn();
  }
}
