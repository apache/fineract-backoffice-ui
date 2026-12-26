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

import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormsModule, NgForm } from '@angular/forms';
import { By } from '@angular/platform-browser';

import { provideFakeAdapters } from '../../testing/adapters';
import { provideTranslateTesting } from '../../testing/i18n-testing';
import { provideIonicTesting } from '../../testing/ionic-testing';
import { SelectFieldComponent, type SelectFieldOption } from './select-field.component';

const OPTIONS: readonly SelectFieldOption[] = [
  { value: 'USD', label: 'US Dollar (USD)' },
  { value: 'EUR', label: 'Euro (EUR)' },
];

const KEYED: readonly SelectFieldOption[] = [
  { value: 'MONTHS', label: 'PAYOFF_PREVIEW.UNIT_MONTHS' },
];

@Component({
  standalone: true,
  imports: [FormsModule, SelectFieldComponent],
  template: `
    <form>
      <app-select-field
        label="PAYOFF_PREVIEW.CURRENCY"
        name="currency"
        testId="currency"
        [required]="true"
        [showError]="showError()"
        [labelsAreKeys]="labelsAreKeys()"
        [options]="options()"
        [ngModel]="value()"
        (ngModelChange)="value.set($event)"
      ></app-select-field>
    </form>
  `,
})
class HostComponent {
  readonly value = signal<string | number | null>(null);
  readonly options = signal<readonly SelectFieldOption[]>(OPTIONS);
  readonly labelsAreKeys = signal(false);
  readonly showError = signal(false);
}

describe('SelectFieldComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        ...provideFakeAdapters().providers,
        ...provideTranslateTesting(),
        provideIonicTesting(),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  const element = () => fixture.nativeElement as HTMLElement;
  const select = () => element().querySelector('ion-select') as unknown as HTMLElement;

  function pick(value: string | number | null): void {
    select().dispatchEvent(new CustomEvent('ionChange', { detail: { value } }));
    fixture.detectChanges();
  }

  /** The same association guarantee as `app-number-field`; see that spec for why. */
  it('names the control with its own label element', () => {
    const labelId = element().querySelector('.field-label')?.getAttribute('id');
    expect(labelId).toBeTruthy();
    expect(select().getAttribute('aria-labelledby')).toBe(labelId);
  });

  it('marks the native button invalid only while an error is showing', async () => {
    const invalid = () =>
      select().shadowRoot?.querySelector('button')?.getAttribute('aria-invalid');
    await vi.waitFor(() => expect(invalid()).toBeNull());

    host.showError.set(true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(invalid()).toBe('true'));

    host.showError.set(false);
    fixture.detectChanges();
    await vi.waitFor(() => expect(invalid()).toBeNull());
  });

  it('describes the control with the error', () => {
    host.showError.set(true);
    fixture.detectChanges();

    const message = document.getElementById(select().getAttribute('aria-describedby') ?? '');
    expect(message?.textContent?.trim()).toBe('COMMON.REQUIRED');
  });

  it('gives each instance a label id of its own', () => {
    const second = TestBed.createComponent(HostComponent);
    second.detectChanges();
    const first = element().querySelector('.field-label')?.getAttribute('id');
    const other = (second.nativeElement as HTMLElement)
      .querySelector('.field-label')
      ?.getAttribute('id');
    expect(first).not.toBe(other);
  });

  it('renders one option per entry, with literal labels by default', () => {
    const options = [...element().querySelectorAll('ion-select-option')];
    expect(options).toHaveLength(2);
    expect(options[0].textContent?.trim()).toBe('US Dollar (USD)');
  });

  it('translates the labels when they are keys', () => {
    host.labelsAreKeys.set(true);
    host.options.set(KEYED);
    fixture.detectChanges();
    // The testing translate adapter echoes the key, which is enough to prove the pipe ran.
    expect(element().querySelector('ion-select-option')?.textContent?.trim()).toBe(
      'PAYOFF_PREVIEW.UNIT_MONTHS',
    );
  });

  it('reports the picked value to the form', () => {
    pick('EUR');
    expect(host.value()).toBe('EUR');
  });

  it('carries a numeric value through without stringifying it', () => {
    host.options.set([
      { value: 1, label: 'Actual' },
      { value: 30, label: '30 days' },
    ]);
    fixture.detectChanges();
    pick(30);
    expect(host.value()).toBe(30);
  });

  it('reports null when the selection is cleared', () => {
    pick('USD');
    pick(null);
    expect(host.value()).toBeNull();
  });

  it('leaves a required field invalid until something is picked', () => {
    const form = fixture.debugElement.query(By.css('form')).injector.get(NgForm);
    expect(form.control.get('currency')?.valid).toBe(false);
    pick('USD');
    expect(form.control.get('currency')?.valid).toBe(true);
  });

  it('marks the control touched once a choice is made', () => {
    const form = fixture.debugElement.query(By.css('form')).injector.get(NgForm);
    expect(form.control.get('currency')?.touched).toBe(false);
    pick('USD');
    expect(form.control.get('currency')?.touched).toBe(true);
  });

  it('writes a value from the form into the control', async () => {
    host.value.set('EUR');
    fixture.detectChanges();
    await fixture.whenStable();
    const field = fixture.debugElement.query(
      (node) => node.componentInstance instanceof SelectFieldComponent,
    ).componentInstance as unknown as { value: () => unknown };
    expect(field.value()).toBe('EUR');
  });
});
