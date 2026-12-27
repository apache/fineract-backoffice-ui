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
import { IonInput, IonItem, IonNote } from '@ionic/angular/standalone';

import { TranslatePipe } from '../../core/adapters';
import { NativeControlAriaDirective } from '../native-control-aria/native-control-aria.directive';

let nextId = 0;

/**
 * One labelled numeric input.
 *
 * ## Why this is a primitive and not `app-form-field` plus an `ion-input`
 *
 * `app-form-field` projects its control, which means the caller imports `IonInput` itself. ADR
 * 0005 puts that import inside `src/app/ui` and nowhere else, so a feature that needs a number
 * had no boundary-respecting way to ask for one: every existing form predates the rule and is
 * carried on the suppression baseline, which only falls.
 *
 * Being a `ControlValueAccessor` rather than a wrapper also fixes the association properly. The
 * label is a real element with an id and the control points at it with `aria-labelledby`, so
 * there is no node to relocate into a slot after render and nothing to go wrong if Ionic changes
 * how it reads labels (#287). The hint and error are linked the same way.
 *
 * ## The value is a number or null, never NaN
 *
 * `ion-input[type=number]` reports an empty field as `''` and a half-typed one as `'-'`. Both
 * become `null` here rather than `NaN`, so `required` sees an empty control and a caller can
 * write `value ?? undefined` without checking for a number that is not one.
 */
@Component({
  selector: 'app-number-field',
  standalone: true,
  imports: [TranslatePipe, IonInput, IonItem, IonNote, NativeControlAriaDirective],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => NumberFieldComponent),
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
        <ion-input
          type="number"
          appNativeControlAria
          [attr.aria-labelledby]="labelId"
          [attr.aria-describedby]="messageId"
          [invalid]="showError()"
          [attr.data-testid]="testId() || null"
          [value]="value()"
          [disabled]="disabled()"
          [min]="min()"
          [max]="max()"
          [step]="step()"
          [placeholder]="placeholder()"
          (ionInput)="onTyped($event)"
          (ionBlur)="onBlur()"
        ></ion-input>
      </ion-item>
      <div [id]="messageId">
        @if (hint() && !showError()) {
          <ion-note class="field-hint">{{ hint() | appTranslate }}</ion-note>
        }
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
      .field-error,
      .field-hint {
        display: block;
        padding-inline-start: 4px;
        font-size: 0.8125rem;
      }
    `,
  ],
})
export class NumberFieldComponent implements ControlValueAccessor {
  /** Translation key for the label. */
  readonly label = input.required<string>();
  readonly required = input(false);
  /** Translation key for a note under the field. Hidden while an error is showing. */
  readonly hint = input('');
  readonly testId = input('');
  readonly placeholder = input('');
  readonly min = input<number | null>(null);
  readonly max = input<number | null>(null);
  readonly step = input<number | string | null>(null);
  readonly showError = input<boolean | null>(false);
  readonly errorKey = input('COMMON.REQUIRED');
  readonly errorTestId = input<string | null>(null);

  private readonly instance = nextId++;
  /** Stable per instance, so the label can be referenced by id. */
  protected readonly labelId = `app-number-field-label-${this.instance}`;
  /** Holds the hint or error. Always rendered, so the control's reference to it never dangles. */
  protected readonly messageId = `app-number-field-message-${this.instance}`;

  protected readonly value = signal<number | null>(null);
  protected readonly disabled = signal(false);

  private onChangeFn: (value: number | null) => void = () => undefined;
  private onTouchedFn: () => void = () => undefined;

  writeValue(value: number | null): void {
    this.value.set(typeof value === 'number' && Number.isFinite(value) ? value : null);
  }

  registerOnChange(fn: (value: number | null) => void): void {
    this.onChangeFn = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouchedFn = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  protected onTyped(event: CustomEvent): void {
    if (this.disabled()) return;
    const raw = (event.detail as { value?: string | number | null }).value;
    const next = toNumberOrNull(raw);
    this.value.set(next);
    this.onChangeFn(next);
  }

  protected onBlur(): void {
    this.onTouchedFn();
  }
}

/** `''`, `'-'` and anything else unparsable all mean "no number yet", not NaN. */
function toNumberOrNull(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === '') {
    return null;
  }
  const parsed = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}
