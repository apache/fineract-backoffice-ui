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

import { Component, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';

import { provideFakeAdapters } from '../testing/adapters';
import { provideTranslateTesting } from '../testing/i18n-testing';
import { provideIonicTesting } from '../testing/ionic-testing';
import { DateFieldComponent } from './date-field/date-field.component';
import { NumberFieldComponent } from './number-field/number-field.component';
import { SearchableSelectComponent } from './searchable-select/searchable-select.component';
import { SelectFieldComponent } from './select-field/select-field.component';

type Value = string | number | null;

const OPTIONS = [
  { value: 1, label: 'First' },
  { value: 2, label: 'Second' },
];

abstract class Host {
  readonly control = new FormControl<Value>(null, Validators.required);
  readonly options = OPTIONS;
}

@Component({
  imports: [ReactiveFormsModule, SelectFieldComponent],
  template: `<app-select-field label="FIELD" [options]="options" [formControl]="control" />`,
})
class SelectHost extends Host {}

@Component({
  imports: [ReactiveFormsModule, NumberFieldComponent],
  template: `<app-number-field label="FIELD" [formControl]="control" />`,
})
class NumberHost extends Host {}

@Component({
  imports: [ReactiveFormsModule, DateFieldComponent],
  template: `<app-date-field label="FIELD" pickerId="contract-picker" [formControl]="control" />`,
})
class DateHost extends Host {}

@Component({
  imports: [ReactiveFormsModule, SearchableSelectComponent],
  template: `<app-searchable-select
    ariaLabel="FIELD"
    [options]="options"
    [formControl]="control"
  />`,
})
class SearchableSelectHost extends Host {}

interface Contract {
  readonly name: string;
  readonly host: Type<Host>;
  readonly first: Value;
  readonly second: Value;
  /** The element that takes focus. */
  readonly focusable: string;
  /** What the user sees for a value; empty for none. */
  readonly shown: (root: HTMLElement) => unknown;
  /** The choices, for a control that does not render them until its trigger is clicked. */
  readonly choices?: string;
  /** The event a finished choice arrives as. */
  readonly choose: (root: HTMLElement, value: Value) => void;
  /** Leaves the control without choosing anything. */
  readonly leave: (root: HTMLElement) => void;
}

const query = <T extends HTMLElement>(root: HTMLElement, selector: string): T => {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`${selector} was not rendered`);
  return found;
};
const emit = (root: HTMLElement, selector: string, type: string, value?: Value): void => {
  query(root, selector).dispatchEvent(new CustomEvent(type, { detail: { value } }));
};
const valueOf = (selector: string) => (root: HTMLElement) =>
  query<HTMLElement & { value?: unknown }>(root, selector).value ?? '';

const CONTRACTS: readonly Contract[] = [
  {
    name: 'app-select-field',
    host: SelectHost,
    first: 1,
    second: 2,
    focusable: 'ion-select',
    shown: valueOf('ion-select'),
    choose: (root, value) => emit(root, 'ion-select', 'ionChange', value),
    leave: (root) => emit(root, 'ion-select', 'ionBlur'),
  },
  {
    name: 'app-number-field',
    host: NumberHost,
    first: 1,
    second: 2,
    focusable: 'ion-input',
    shown: valueOf('ion-input'),
    choose: (root, value) => emit(root, 'ion-input', 'ionInput', value),
    leave: (root) => emit(root, 'ion-input', 'ionBlur'),
  },
  {
    name: 'app-date-field',
    host: DateHost,
    first: '2026-06-15',
    second: '2026-07-01',
    focusable: 'ion-datetime-button',
    shown: valueOf('ion-datetime'),
    choose: (root, value) => emit(root, 'ion-datetime', 'ionChange', value),
    leave: (root) => emit(root, 'ion-modal', 'didDismiss'),
  },
  {
    name: 'app-searchable-select',
    host: SearchableSelectHost,
    first: 1,
    second: 2,
    focusable: 'button.trigger',
    shown: (root) => {
      const label = query(root, '.value').textContent?.trim();
      return OPTIONS.find((option) => option.label === label)?.value ?? '';
    },
    choices: '[data-testid^="searchable-select-option-"]',
    // Ionic moves an open modal out of the component, so the options are looked up in the page.
    choose: (_, value) =>
      query(document.body, `[data-testid="searchable-select-option-${value}"]`).click(),
    leave: () => emit(document.body, 'ion-modal', 'didDismiss'),
  },
];

/** The value, touched and disabled behaviour ADR 0005 asks every form control to share. */
describe.each(CONTRACTS)('$name form control contract', (contract) => {
  let fixture: ComponentFixture<Host>;
  let control: FormControl<Value>;
  let root: HTMLElement;

  const settle = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const open = async () => {
    const { choices } = contract;
    if (!choices) return;
    query(root, contract.focusable).click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      query(document.body, choices);
    });
  };
  const isDisabled = () => query<HTMLButtonElement>(root, contract.focusable).disabled;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [contract.host],
      providers: [
        ...provideFakeAdapters().providers,
        ...provideTranslateTesting(),
        provideIonicTesting(),
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(contract.host);
    control = fixture.componentInstance.control;
    root = fixture.nativeElement;
    await settle();
  });

  // An open modal sits outside the fixture, so it would otherwise still be there for the next test.
  afterEach(() => {
    fixture.destroy();
    document.querySelectorAll('ion-modal').forEach((modal) => modal.remove());
  });

  it('shows a value the form writes, without reporting it back as an edit', async () => {
    control.setValue(contract.first);
    await settle();

    expect(contract.shown(root)).toBe(contract.first);
    expect(control.dirty).toBe(false);
  });

  it('reports a chosen value to the form with its type unchanged', async () => {
    await open();
    contract.choose(root, contract.second);
    await settle();

    expect(control.value).toBe(contract.second);
    expect(control.dirty).toBe(true);
    expect(control.valid).toBe(true);
  });

  it('goes back to empty on reset', async () => {
    control.setValue(contract.first);
    await settle();
    control.reset();
    await settle();

    expect(contract.shown(root)).toBe('');
    expect(control.value).toBeNull();
    expect(control.invalid).toBe(true);
  });

  it('is touched once the user leaves it, even with nothing chosen', async () => {
    await open();
    expect(control.touched).toBe(false);

    contract.leave(root);

    expect(control.touched).toBe(true);
    expect(control.dirty).toBe(false);
  });

  it('follows the form control when it is disabled and enabled again', async () => {
    control.disable();
    await settle();
    expect(isDisabled()).toBe(true);

    control.enable();
    await settle();
    expect(isDisabled()).toBe(false);
  });

  it('ignores a choice that arrives after it is disabled', async () => {
    control.setValue(contract.first);
    await open();
    control.disable();
    await settle();
    contract.choose(root, contract.second);

    expect(control.value).toBe(contract.first);
  });

  it('still shows a value the form writes while disabled', async () => {
    control.disable();
    control.setValue(contract.second);
    await settle();

    expect(contract.shown(root)).toBe(contract.second);
    expect(isDisabled()).toBe(true);
  });
});
