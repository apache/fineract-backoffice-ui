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

import { AvatarComponent, initialsOf } from './avatar.component';

const PHOTO = 'data:image/png;base64,iVBORw0KGgo=';

describe('initialsOf', () => {
  it('takes the first letters of the first and last words', () => {
    expect(initialsOf('Amara Okafor')).toBe('AO');
    expect(initialsOf('  maria  de la  cruz ')).toBe('MC');
  });

  it('uses one letter for a one-word name, and none for no name', () => {
    expect(initialsOf('Cooperative')).toBe('C');
    expect(initialsOf(' '.repeat(3))).toBe('');
    expect(initialsOf(null)).toBe('');
    expect(initialsOf(undefined)).toBe('');
  });

  it('keeps a letter outside the basic plane whole', () => {
    expect(initialsOf('𝒜da Lovelace')).toBe('𝒜L');
  });
});

describe('AvatarComponent', () => {
  let fixture: ComponentFixture<AvatarComponent>;

  /** `alt` is required, so every render passes one, as every real caller must. */
  function render(inputs: Record<string, unknown>): HTMLElement {
    fixture = TestBed.createComponent(AvatarComponent);
    for (const [name, value] of Object.entries({ alt: 'Photo of Amara Okafor', ...inputs })) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const byTestId = (root: HTMLElement, id: string) =>
    root.querySelector(`[data-testid="${CSS.escape(id)}"]`) as HTMLElement | null;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AvatarComponent] });
  });

  it('shows the photo with its text alternative', () => {
    const root = render({ src: PHOTO, alt: 'Photo of Amara Okafor', name: 'Amara Okafor' });

    const img = byTestId(root, 'avatar-img') as HTMLImageElement;
    expect(img.getAttribute('src')).toBe(PHOTO);
    expect(img.getAttribute('alt')).toBe('Photo of Amara Okafor');
    expect(byTestId(root, 'avatar-initials')).toBeNull();
  });

  it('shows the initials when there is no photo, hidden from assistive technology', () => {
    const root = render({ name: 'Amara Okafor' });

    const initials = byTestId(root, 'avatar-initials');
    expect(initials?.textContent?.trim()).toBe('AO');
    expect(initials?.getAttribute('aria-hidden')).toBe('true');
  });

  it('shows the initials of a name outside the basic plane', () => {
    const root = render({ name: '𝒜da Lovelace' });

    expect(byTestId(root, 'avatar-initials')?.textContent?.trim()).toBe('𝒜L');
  });

  it('shows the person icon when there is no name either', () => {
    const root = render({ name: null });

    expect(byTestId(root, 'avatar-initials')).toBeNull();
    expect(byTestId(root, 'avatar-icon')?.getAttribute('name')).toBe('person-outline');
  });

  it('tells the caller when the browser cannot draw the photo', () => {
    const root = render({ src: PHOTO, alt: 'Photo of Amara Okafor', name: 'Amara Okafor' });
    const errors = vi.fn();
    fixture.componentInstance.imageError.subscribe(errors);

    byTestId(root, 'avatar-img')!.dispatchEvent(new Event('error'));

    expect(errors).toHaveBeenCalledTimes(1);
  });

  it('covers itself with an announced spinner while busy', () => {
    const root = render({ name: 'Amara Okafor', busy: true, busyLabel: 'Uploading photo' });

    const busy = byTestId(root, 'avatar-progress');
    expect(busy?.querySelector('app-spinner')).not.toBeNull();
    expect(busy?.querySelector('[data-testid="ui-spinner"]')?.getAttribute('aria-label')).toBe(
      'Uploading photo',
    );
  });

  it('shows no spinner when not busy', () => {
    const root = render({ name: 'Amara Okafor' });

    expect(byTestId(root, 'avatar-progress')).toBeNull();
  });

  it('is 64px across by default, and the size it is given otherwise', () => {
    const root = render({ name: 'Amara Okafor' });
    expect(byTestId(root, 'avatar')?.style.width).toBe('64px');
    expect(byTestId(root, 'avatar')?.style.height).toBe('64px');

    fixture.componentRef.setInput('size', 40);
    fixture.detectChanges();

    expect(byTestId(root, 'avatar')?.style.width).toBe('40px');
    expect(byTestId(root, 'avatar-initials')?.style.fontSize).toBe('15px');
  });

  it('prefixes its test ids as the caller asks', () => {
    const root = render({
      src: PHOTO,
      alt: 'Photo of Amara Okafor',
      testIdPrefix: 'client-avatar',
    });

    expect(byTestId(root, 'client-avatar')).not.toBeNull();
    expect(byTestId(root, 'client-avatar-img')).not.toBeNull();
  });
});
