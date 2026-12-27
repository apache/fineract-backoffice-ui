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
import { NumberFieldComponent } from './number-field.component';

@Component({
  standalone: true,
  imports: [FormsModule, NumberFieldComponent],
  template: `
    <form>
      <app-number-field
        label="PAYOFF_PREVIEW.AMOUNT"
        name="amount"
        testId="amount"
        [required]="true"
        hint="PAYOFF_PREVIEW.RATE_HINT"
        [showError]="showError()"
        [ngModel]="value()"
        (ngModelChange)="value.set($event)"
      ></app-number-field>
    </form>
  `,
})
class HostComponent {
  readonly value = signal<number | null>(null);
  readonly showError = signal(false);
}

describe('NumberFieldComponent', () => {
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
  const input = () => element().querySelector('ion-input') as unknown as HTMLElement;

  function type(value: string): void {
    input().dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    fixture.detectChanges();
  }

  /**
   * The whole reason this is a primitive rather than `app-form-field` plus an `ion-input`: the
   * label is a real element and the control points at it, so the association does not depend on
   * a node being relocated into a slot after render (#287).
   */
  it('names the native control with its own label element', () => {
    const labelId = element().querySelector('.field-label')?.getAttribute('id');
    expect(labelId).toBeTruthy();
    // Ionic lifts `aria-*` off the host onto the input it renders inside, which is where the
    // association has to land for a screen reader. Asserted there rather than on the host, so
    // this fails if the attribute stops arriving at the control a user actually focuses.
    expect(element().querySelector('ion-input input')?.getAttribute('aria-labelledby')).toBe(
      labelId,
    );
  });

  it('describes the native control with whichever message is showing', () => {
    const native = element().querySelector('ion-input input');
    const description = () =>
      document.getElementById(native?.getAttribute('aria-describedby') ?? '')?.textContent;
    expect(description()?.trim()).toBe('PAYOFF_PREVIEW.RATE_HINT');

    host.showError.set(true);
    fixture.detectChanges();
    expect(description()?.trim()).toBe('COMMON.REQUIRED');
  });

  it('marks the native control invalid only while an error is showing', async () => {
    const invalid = () => element().querySelector('ion-input input')?.getAttribute('aria-invalid');
    expect(invalid()).toBeNull();

    host.showError.set(true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(invalid()).toBe('true'));

    host.showError.set(false);
    fixture.detectChanges();
    await vi.waitFor(() => expect(invalid()).toBeNull());
  });

  it('gives each instance a label id of its own', async () => {
    const second = TestBed.createComponent(HostComponent);
    second.detectChanges();
    const first = element().querySelector('.field-label')?.getAttribute('id');
    const other = (second.nativeElement as HTMLElement)
      .querySelector('.field-label')
      ?.getAttribute('id');
    expect(first).not.toBe(other);
  });

  it('marks a required field for sighted users without putting the marker in the name', () => {
    const marker = element().querySelector('.required-marker');
    expect(marker?.textContent).toBe('*');
    expect(marker?.getAttribute('aria-hidden')).toBe('true');
  });

  it('reports a typed number to the form', () => {
    type('250000');
    expect(host.value()).toBe(250_000);
  });

  it.each([
    ['', 'an empty field'],
    ['-', 'a half-typed negative'],
    ['abc', 'something unparsable'],
  ])('reports null rather than NaN for %s (%s)', (raw) => {
    type('12');
    type(raw);
    expect(host.value()).toBeNull();
  });

  it('leaves a required field invalid while it holds no number', () => {
    const form = fixture.debugElement.query(By.css('form')).injector.get(NgForm);
    expect(form.control.get('amount')?.valid).toBe(false);
    type('5');
    expect(form.control.get('amount')?.valid).toBe(true);
  });

  /**
   * Read off the component rather than the `ion-input`: the harness stubs Ionic, so asserting
   * on the stub's own property would test the harness instead of `writeValue`.
   */
  function controlValue(): number | null {
    const field = fixture.debugElement.query(
      (node) => node.componentInstance instanceof NumberFieldComponent,
    ).componentInstance as unknown as { value: () => number | null };
    return field.value();
  }

  it('writes a value from the form into the control', async () => {
    host.value.set(42);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(controlValue()).toBe(42);
  });

  it('ignores a non-finite value written from the form', async () => {
    host.value.set(Number.NaN);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(controlValue()).toBeNull();
  });

  it('marks the control touched on blur, not on every keystroke', () => {
    const form = fixture.debugElement.query(By.css('form')).injector.get(NgForm);
    type('7');
    expect(form.control.get('amount')?.touched).toBe(false);
    input().dispatchEvent(new CustomEvent('ionBlur'));
    fixture.detectChanges();
    expect(form.control.get('amount')?.touched).toBe(true);
  });
});
