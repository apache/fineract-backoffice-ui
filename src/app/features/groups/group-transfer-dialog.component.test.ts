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
import { NEVER, of, throwError } from 'rxjs';

import { GROUP_SEARCH_API, GroupMatch } from '../../core/adapters';
import { FakeOverlayAdapter, provideFakeAdapters } from '../../testing/adapters';
import { GroupTransferDialogComponent } from './group-transfer-dialog.component';

const ACTIVE = { id: 300, value: 'Active' };
const MEMBERS = [
  { id: 11, accountNo: '000011', displayName: 'Amina Yusuf', status: ACTIVE },
  { id: 12, accountNo: '000012', displayName: 'Beatrice Wanjiru', status: { id: 100 } },
  { id: 13, displayName: 'Chidi Okonkwo', status: ACTIVE },
];
const GROUPS: GroupMatch[] = [
  { id: 7, name: 'Kibera', accountNumber: '000007', active: true },
  { id: 8, name: 'Riverside', accountNumber: '000008', active: true },
  { id: 9, name: 'Riverbank', accountNumber: null, active: false },
];

describe('GroupTransferDialogComponent', () => {
  let fixture: ComponentFixture<GroupTransferDialogComponent>;
  let component: GroupTransferDialogComponent;
  let overlay: FakeOverlayAdapter;
  const search = vi.fn();

  const query = (testId: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid="${CSS.escape(testId)}"]`);

  function setup(members = MEMBERS): void {
    const adapters = provideFakeAdapters();
    overlay = adapters.overlay;
    TestBed.configureTestingModule({
      imports: [GroupTransferDialogComponent],
      providers: [...adapters.providers, { provide: GROUP_SEARCH_API, useValue: { search } }],
    });
    fixture = TestBed.createComponent(GroupTransferDialogComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('data', { groupId: 7, officeId: 3, members });
    fixture.detectChanges();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    search.mockReset();
    search.mockReturnValue(of(GROUPS));
  });

  afterEach(() => vi.useRealTimers());

  it('offers only the active members and says why the others are missing', () => {
    setup();
    expect(query('group-transfer-member-11')).not.toBeNull();
    expect(query('group-transfer-member-12')).toBeNull();
    expect(query('group-transfer-member-13')).not.toBeNull();
    expect(query('group-transfer-inactive-note')).not.toBeNull();
  });

  it('leaves the inactive note out when every member is active', () => {
    setup([MEMBERS[0]]);
    expect(query('group-transfer-inactive-note')).toBeNull();
  });

  it('offers the active groups of the same office, without the current one', () => {
    setup();
    component.search('');
    vi.advanceTimersByTime(0);

    expect(search).toHaveBeenCalledWith(3, '');
    expect(component.destinations()).toEqual([{ value: 8, label: 'Riverside (000008)' }]);
    expect(component.loading()).toBe(false);
  });

  it('waits for a pause in typing before it searches', () => {
    setup();
    component.search('Ri');
    component.search('River');
    vi.advanceTimersByTime(299);
    expect(search).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(search.mock.calls).toEqual([[3, 'River']]);
  });

  it('can search again after a failed search', () => {
    setup();
    search.mockReturnValueOnce(throwError(() => new Error('offline')));
    component.search('');
    vi.advanceTimersByTime(0);
    expect(component.destinations()).toEqual([]);
    expect(component.loading()).toBe(false);

    component.search('');
    vi.advanceTimersByTime(0);
    expect(component.destinations()).toHaveLength(1);
  });

  it('drops the answer to an earlier search', () => {
    setup();
    search.mockReturnValueOnce(NEVER);
    component.search('');
    vi.advanceTimersByTime(0);
    expect(component.loading()).toBe(true);
    component.search('River');
    vi.advanceTimersByTime(300);
    expect(component.loading()).toBe(false);
  });

  it('needs both a member and a destination, then answers with what was chosen', () => {
    setup();
    component.onConfirm();
    expect(overlay.dismissals).toEqual([]);

    query('group-transfer-member-11')!.click();
    query('group-transfer-member-13')!.click();
    query('group-transfer-member-11')!.click();
    expect(component.isValid()).toBe(false);

    component.destinationGroupId.set(8);
    expect(component.isValid()).toBe(true);
    query('group-transfer-inherit-officer')!.click();
    component.onConfirm();

    expect(overlay.dismissals).toEqual([
      { destinationGroupId: 8, clientIds: [13], inheritLoanOfficer: false },
    ]);
  });
});
