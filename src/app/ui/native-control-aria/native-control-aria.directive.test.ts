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

import { NativeControlAriaDirective } from './native-control-aria.directive';

@Component({
  standalone: true,
  imports: [NativeControlAriaDirective],
  template: `
    <span id="label">Currency</span>
    <div
      class="host"
      appNativeControlAria
      aria-labelledby="label"
      aria-describedby="message"
      [invalid]="invalid()"
    ></div>
    <div id="message"></div>
  `,
})
class HostComponent {
  readonly invalid = signal(false);
}

/** jsdom has no ARIA element reflection, so the two properties are declared for these tests. */
const REFLECTED = ['ariaLabelledByElements', 'ariaDescribedByElements'] as const;

describe('NativeControlAriaDirective', () => {
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(() => {
    for (const name of REFLECTED) {
      Object.defineProperty(HTMLButtonElement.prototype, name, {
        configurable: true,
        writable: true,
        value: null,
      });
    }
    fixture = TestBed.createComponent(HostComponent);
  });

  afterEach(() => {
    for (const name of REFLECTED) {
      Reflect.deleteProperty(HTMLButtonElement.prototype, name);
    }
  });

  const query = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)!;

  /** Stands in for a component that renders its button into a shadow root. */
  function renderButton(root: ShadowRoot): HTMLButtonElement {
    const button = document.createElement('button');
    root.append(button);
    return button;
  }

  it('names the button with the label followed by itself, and describes it', () => {
    const button = renderButton(query('.host').attachShadow({ mode: 'open' }));
    fixture.detectChanges();

    expect(button.ariaLabelledByElements).toEqual([query('#label'), button]);
    expect(button.ariaDescribedByElements).toEqual([query('#message')]);
    expect(query('.host').hasAttribute('aria-labelledby')).toBe(false);
    expect(query('.host').hasAttribute('aria-describedby')).toBe(false);
  });

  it('waits for a button that is rendered later', async () => {
    const root = query('.host').attachShadow({ mode: 'open' });
    fixture.detectChanges();
    const button = renderButton(root);

    await vi.waitFor(() =>
      expect(button.ariaLabelledByElements).toEqual([query('#label'), button]),
    );
  });

  it('finds the control of a host without a shadow root', () => {
    const native = document.createElement('input');
    query('.host').append(native);
    fixture.componentInstance.invalid.set(true);
    fixture.detectChanges();
    // The control is found after the first render, so the state reaches it on the next one.
    fixture.detectChanges();

    expect(native.getAttribute('aria-invalid')).toBe('true');
  });

  it('keeps aria-invalid in step with the input', () => {
    const button = renderButton(query('.host').attachShadow({ mode: 'open' }));
    fixture.detectChanges();
    expect(button.hasAttribute('aria-invalid')).toBe(false);

    fixture.componentInstance.invalid.set(true);
    fixture.detectChanges();
    expect(button.getAttribute('aria-invalid')).toBe('true');

    fixture.componentInstance.invalid.set(false);
    fixture.detectChanges();
    expect(button.hasAttribute('aria-invalid')).toBe(false);
  });
});
