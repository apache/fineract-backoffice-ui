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

import { Component, computed, input, output } from '@angular/core';

import { IconComponent } from '../../../ui/icon/icon.component';
import { SpinnerComponent } from '../../../ui/spinner/spinner.component';

/** Up to two initials, from the first and last words of the name. */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  // `Array.from` splits by code point, so a name starting outside the BMP keeps its letter whole.
  const first = Array.from(words[0])[0] ?? '';
  const last = words.length > 1 ? (Array.from(words.at(-1) ?? '')[0] ?? '') : '';
  return (first + last).toLocaleUpperCase();
}

/**
 * A round photo of a person, or their initials, or a person icon — in that order.
 *
 * Presentational only: it knows nothing of clients, staff, the API or permissions. The caller
 * loads the photo (a `data:` URL, which the deployment CSP allows) and decides what `busy` means.
 * That is what lets the client header use it today and the staff screens in the follow-up to #796
 * without a second copy.
 *
 * `alt` is a required input, so a caller cannot ship a photo without a text alternative: a template
 * that leaves it out does not compile.
 */
@Component({
  selector: 'app-avatar',
  standalone: true,
  imports: [IconComponent, SpinnerComponent],
  template: `
    <div
      class="avatar"
      [attr.data-testid]="testIdPrefix()"
      [style.width.px]="size()"
      [style.height.px]="size()"
    >
      @if (src()) {
        <img
          [attr.data-testid]="testIdPrefix() + '-img'"
          [src]="src()"
          [alt]="alt()"
          (error)="imageError.emit()"
        />
      } @else if (initials()) {
        <!-- A name is always printed beside an avatar, so the initials would only repeat it. -->
        <span
          class="initials"
          [attr.data-testid]="testIdPrefix() + '-initials'"
          [style.font-size.px]="size() * 0.375"
          aria-hidden="true"
          >{{ initials() }}</span
        >
      } @else {
        <app-icon
          [attr.data-testid]="testIdPrefix() + '-icon'"
          name="person-outline"
          [style.font-size.px]="size() / 2"
        />
      }

      @if (busy()) {
        <div class="busy" [attr.data-testid]="testIdPrefix() + '-progress'">
          <app-spinner [label]="busyLabel()" />
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: inline-block;
        flex-shrink: 0;
      }
      .avatar {
        position: relative;
        border-radius: 50%;
        overflow: hidden;
        background-color: var(--primary-color, #3f51b5);
        color: #fff;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      img {
        width: 100%;
        height: 100%;
        /* Fineract's scaling can overshoot the requested box by a few pixels. */
        object-fit: cover;
      }
      .initials {
        font-weight: 500;
        line-height: 1;
      }
      .busy {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        /*
         * The card's own surface, opaque: app-spinner keeps Ionic's mid-grey and offers no colour
         * of its own, which is lost on the avatar's blue and on the initials beneath it.
         */
        background-color: var(--card-bg, #fff);
        border: 1px solid var(--surface-sunken, #e9ecef);
        border-radius: 50%;
      }
    `,
  ],
})
export class AvatarComponent {
  /** The photo as a `data:` URL, or `null` for none. */
  readonly src = input<string | null>(null);
  /** The person's name, for the initials. */
  readonly name = input<string | null | undefined>(null);
  /** Already-translated text alternative for the photo, e.g. "Photo of Amara Okafor". */
  readonly alt = input.required<string>();
  /** Covers the avatar with a spinner — while a new photo uploads, say. */
  readonly busy = input(false);
  /** Already-translated announcement for the spinner. */
  readonly busyLabel = input<string>();
  /** Diameter in CSS pixels. */
  readonly size = input(64);
  /** Prefix for the `data-testid`s: `{prefix}`, `{prefix}-img`, `{prefix}-initials`, … */
  readonly testIdPrefix = input('avatar');

  /** The browser could not draw `src`. The caller should drop it so the initials show. */
  readonly imageError = output<void>();

  protected readonly initials = computed(() => initialsOf(this.name()));
}
