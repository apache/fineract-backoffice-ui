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

import {
  DestroyRef,
  Directive,
  ElementRef,
  afterNextRender,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';

/** The focusable element Ionic renders for a field. */
type NativeControl = HTMLInputElement | HTMLButtonElement;

/**
 * Carries a field's label, message and invalid state to the element a user actually focuses.
 *
 * `ion-select` and `ion-datetime-button` keep that element, a `<button>`, in a shadow root and
 * leave `aria-labelledby` and `aria-describedby` on the host. Copying the ids inward would not
 * help, because ids do not resolve across that boundary. Element references do, so the button is
 * given the elements themselves.
 *
 * `ion-input` moves both attributes to its own `<input>`, so it only needs `invalid`.
 *
 * `invalid` is written directly rather than through Ionic's `ion-invalid ion-touched` classes.
 * Ionic's Angular wrappers look up the nearest `NgControl`, which inside a field is the field's
 * own, and drop those classes again whenever its status changes.
 */
@Directive({
  selector: '[appNativeControlAria]',
  standalone: true,
})
export class NativeControlAriaDirective {
  /** Whether the field is showing an error. */
  readonly invalid = input<boolean | null>(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly control = signal<NativeControl | null>(null);

  constructor() {
    const destroyRef = inject(DestroyRef);

    effect(() => {
      const control = this.control();
      if (!control) return;
      if (this.invalid()) {
        control.setAttribute('aria-invalid', 'true');
      } else {
        control.removeAttribute('aria-invalid');
      }
    });

    afterNextRender(() => {
      const root = this.host.shadowRoot ?? this.host;

      // Ionic renders the control asynchronously, so it may not be there yet.
      const connect = () => {
        const control = root.querySelector<NativeControl>('input, button');
        if (!control) return false;
        this.attach(control);
        return true;
      };
      if (connect()) return;
      const observer = new MutationObserver(() => {
        if (connect()) observer.disconnect();
      });
      observer.observe(root, { childList: true, subtree: true });
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  private attach(control: NativeControl): void {
    const label = this.referencedBy('aria-labelledby');
    const description = this.referencedBy('aria-describedby');

    if (label && 'ariaLabelledByElements' in control) {
      // The control itself comes second, so its current value is announced after the label.
      control.ariaLabelledByElements = [label, control];
      this.host.removeAttribute('aria-labelledby');
    }
    if (description && 'ariaDescribedByElements' in control) {
      control.ariaDescribedByElements = [description];
      this.host.removeAttribute('aria-describedby');
    }
    this.control.set(control);
  }

  private referencedBy(attribute: string): HTMLElement | null {
    const id = this.host.getAttribute(attribute);
    return id ? this.host.ownerDocument.getElementById(id) : null;
  }
}
