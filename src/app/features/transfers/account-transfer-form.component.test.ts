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

import { createSpyObj, SpyObj } from '../../testing/mocks';
import { ChangeDetectorRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { AccountTransferFormComponent } from './account-transfer-form.component';
import { AccountTransfersService, OfficesService, ClientService } from '../../api';
import { ActivatedRoute, Router } from '@angular/router';
import { of, throwError, Observable, Subject } from 'rxjs';
import { provideTranslateTesting } from '../../testing/i18n-testing';
import { provideIonicTesting } from '../../testing/ionic-testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

describe('AccountTransferFormComponent', () => {
  let component: AccountTransferFormComponent;
  let fixture: ComponentFixture<AccountTransferFormComponent>;
  let transfersServiceSpy: SpyObj<AccountTransfersService>;
  let officesServiceSpy: SpyObj<OfficesService>;
  let clientServiceSpy: SpyObj<ClientService>;
  let routerSpy: SpyObj<Router>;
  let activatedRouteQueryParams: Record<string, string>;
  const openPicker = (side: 'from' | 'to') =>
    fixture.debugElement
      .query(By.css(`app-searchable-select[name="${side}ClientId"]`))
      .componentInstance.open();

  beforeEach(async () => {
    transfersServiceSpy = createSpyObj(['postAccounttransfers']);
    officesServiceSpy = createSpyObj(['getOffices']);
    clientServiceSpy = createSpyObj([
      'getClients',
      'getClientsClientId',
      'getClientsClientIdAccounts',
    ]);
    routerSpy = createSpyObj(['navigate']);

    officesServiceSpy.getOffices.mockReturnValue(
      of([{ id: 1, name: 'Head Office' }]) as unknown as Observable<never>,
    );
    clientServiceSpy.getClients.mockReturnValue(
      of({ pageItems: [{ id: 10, displayName: 'John Doe' }] }) as unknown as Observable<never>,
    );
    clientServiceSpy.getClientsClientId.mockReturnValue(
      of({ id: 10, displayName: 'John Doe' }) as unknown as Observable<never>,
    );
    clientServiceSpy.getClientsClientIdAccounts.mockReturnValue(
      of({
        savingsAccounts: [{ id: 22, accountNo: 'S01', productName: 'Savings A' }],
        loanAccounts: [{ id: 11, accountNo: 'L01', productName: 'Loan A' }],
      }) as unknown as Observable<never>,
    );

    activatedRouteQueryParams = {
      fromOfficeId: '1',
      fromClientId: '10',
      fromAccountId: '22',
      fromAccountType: '2',
    };

    await TestBed.configureTestingModule({
      imports: [AccountTransferFormComponent],
      providers: [
        ...provideTranslateTesting(),
        provideIonicTesting(),
        { provide: AccountTransfersService, useValue: transfersServiceSpy },
        { provide: OfficesService, useValue: officesServiceSpy },
        { provide: ClientService, useValue: clientServiceSpy },
        { provide: Router, useValue: routerSpy },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParams: activatedRouteQueryParams,
            },
          },
        },
        provideNoopAnimations(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(AccountTransferFormComponent);
    component = fixture.componentInstance;
    routerSpy.navigate.mockClear();
  });

  it('should create and load offices, client list, and accounts on init', () => {
    fixture.detectChanges();

    expect(component).toBeTruthy();
    expect(officesServiceSpy.getOffices).toHaveBeenCalled();
    expect(clientServiceSpy.getClientsClientIdAccounts).toHaveBeenCalledWith(10);
    expect(component.fromAccounts()).toHaveLength(1);
    expect(component.fromAccounts()[0].id).toBe(22);
  });

  it('searches the clients of the chosen office when the picker opens', () => {
    fixture.detectChanges();
    component.request.toOfficeId = '1';
    component.onOfficeChange('to');

    openPicker('to');
    expect(clientServiceSpy.getClients.mock.lastCall?.[0]).toBe(1);
    expect(component.toClients.options()).toEqual([{ value: '10', label: 'John Doe' }]);
  });

  it('should load loan accounts when account type changes to loan', () => {
    fixture.detectChanges();
    component.request.toClientId = '10';
    component.request.toAccountType = '1';
    component.onAccountTypeChange('to');

    expect(clientServiceSpy.getClientsClientIdAccounts).toHaveBeenCalledWith(10);
    expect(component.toAccounts()).toHaveLength(1);
    expect(component.toAccounts()[0].id).toBe(11); // Loan A
  });

  it('should submit transfer request successfully', () => {
    transfersServiceSpy.postAccounttransfers.mockReturnValue(
      of({}) as unknown as Observable<never>,
    );
    fixture.detectChanges();

    component.request.fromOfficeId = '1';
    component.request.fromClientId = '10';
    component.request.fromAccountId = '22';
    component.request.fromAccountType = '2';
    component.request.toOfficeId = '1';
    component.request.toClientId = '10';
    component.request.toAccountId = '22';
    component.request.toAccountType = '2';
    component.request.transferAmount = '100';
    component.request.transferDescription = 'Payment';
    component.transferDate = new Date(2026, 5, 16);

    component.onSubmit();

    expect(transfersServiceSpy.postAccounttransfers).toHaveBeenCalled();
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/clients/view', '10']);
  });

  it('should handle submission error', () => {
    transfersServiceSpy.postAccounttransfers.mockReturnValue(
      throwError(() => new Error('Error')) as unknown as Observable<never>,
    );
    vi.spyOn(console, 'error');
    fixture.detectChanges();

    component.onSubmit();
    expect(console.error).toHaveBeenCalled();
  });

  it('should navigate away on cancel', () => {
    fixture.detectChanges();
    routerSpy.navigate.mockClear();
    component.onCancel();
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/clients/view', '10']);
  });

  it('should navigate to clients list on cancel if no client ID is set', () => {
    fixture.detectChanges();
    component.request.fromClientId = undefined;
    routerSpy.navigate.mockClear();
    component.onCancel();
    expect(routerSpy.navigate).toHaveBeenCalledWith(['/clients']);
  });

  // Regression coverage for #585: required fields carried no visible marker, and an invalid
  // field produced no on-screen message even after the user interacted with it.
  describe('required-field feedback', () => {
    // The nine controls #585 measured as required on this form, paired with the select
    // element carrying the marker, so a marker on the wrong control fails this test.
    const requiredControlIds = [
      'transfer-from-office-select',
      'transfer-from-client-select',
      'transfer-from-account-type-select',
      'transfer-from-account-select',
      'transfer-to-office-select',
      'transfer-to-client-select',
      'transfer-to-account-type-select',
      'transfer-to-account-select',
      'transfer-amount-input',
    ];

    it('marks exactly the nine required controls and leaves the optional description unmarked', () => {
      fixture.detectChanges();

      const html = (fixture.nativeElement as HTMLElement).innerHTML;
      const markerCount = (html.match(/class="required-marker"/g) ?? []).length;
      expect(markerCount).toBe(requiredControlIds.length);

      for (const id of requiredControlIds) {
        const control = fixture.nativeElement.querySelector(`#${id}`);
        expect(control, `expected #${id} to be rendered`).not.toBeNull();
        const item = control!.closest('ion-item');
        expect(
          item!.querySelector('.required-marker'),
          `expected #${id}'s label to carry a required marker`,
        ).not.toBeNull();
      }

      const descriptionItem = fixture.nativeElement
        .querySelector('#transfer-description-input')
        .closest('ion-item');
      expect(descriptionItem.querySelector('.required-marker')).toBeNull();
    });

    it('shows no field error until the user has touched the field', () => {
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="transfer-amount-error"]'),
      ).toBeNull();
    });

    it('shows the required message once an empty required field is blurred', () => {
      fixture.detectChanges();

      const amountInput = fixture.nativeElement.querySelector('#transfer-amount-input')!;
      amountInput.dispatchEvent(new CustomEvent('ionBlur'));
      fixture.detectChanges();

      const error = fixture.nativeElement.querySelector('[data-testid="transfer-amount-error"]');
      expect(error).not.toBeNull();
      // provideTranslateTesting() loads no catalogue, so the pipe renders the key itself.
      expect(error!.textContent).toContain('COMMON.REQUIRED');
    });

    it('associates the amount error with its input via aria-invalid and aria-describedby', () => {
      fixture.detectChanges();

      const amountInput = fixture.nativeElement.querySelector('#transfer-amount-input')!;
      // Untouched-but-invalid renders `aria-invalid="false"`: the control is only
      // flagged once the user has had a chance to fill it in, matching the visible error.
      expect(amountInput.getAttribute('aria-invalid')).toBe('false');
      expect(amountInput.getAttribute('aria-describedby')).toBeNull();

      amountInput.dispatchEvent(new CustomEvent('ionBlur'));
      fixture.detectChanges();

      const error = fixture.nativeElement.querySelector('#transfer-amount-error');
      expect(error).not.toBeNull();
      expect(error!.getAttribute('role')).toBe('alert');
      expect(amountInput.getAttribute('aria-invalid')).toBe('true');
      expect(amountInput.getAttribute('aria-describedby')).toBe('transfer-amount-error');
    });

    it('associates a required select error with its control via aria-invalid and aria-describedby', () => {
      // The "to" client select is never pre-filled (unlike the "from" side, which the
      // query params and office-load side effects populate), so it starts out invalid.
      fixture.detectChanges();

      const clientSelect = fixture.nativeElement.querySelector('#transfer-to-client-select')!;
      expect(clientSelect.getAttribute('aria-invalid')).toBe('false');

      clientSelect.dispatchEvent(new CustomEvent('ionBlur', { bubbles: true }));
      fixture.detectChanges();

      const error = fixture.nativeElement.querySelector('#transfer-to-client-error');
      expect(error).not.toBeNull();
      expect(error!.getAttribute('role')).toBe('alert');
      expect(clientSelect.getAttribute('aria-invalid')).toBe('true');
      expect(clientSelect.getAttribute('aria-describedby')).toBe('transfer-to-client-error');
    });

    it('hides the field error again once the field is filled in', () => {
      fixture.detectChanges();
      const amountInput = fixture.nativeElement.querySelector('#transfer-amount-input')!;
      amountInput.dispatchEvent(new CustomEvent('ionBlur'));
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector('[data-testid="transfer-amount-error"]'),
      ).not.toBeNull();

      // Go through the same event the CVA itself listens for (it reads `$event.target.value`,
      // not `detail`), rather than mutating the bound property directly, so this exercises
      // what a real keystroke does.
      (amountInput as HTMLInputElement).value = '100';
      amountInput.dispatchEvent(new CustomEvent('ionInput'));
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="transfer-amount-error"]'),
      ).toBeNull();
      expect(amountInput.getAttribute('aria-invalid')).toBe('false');
      expect(amountInput.getAttribute('aria-describedby')).toBeNull();
    });

    it('shows a hint next to the submit button while the form is incomplete', async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const hint = fixture.nativeElement.querySelector('[data-testid="transfer-submit-hint"]');
      expect(hint).not.toBeNull();
      expect(hint!.textContent).toContain('COMMON.COMPLETE_REQUIRED_FIELDS');
    });

    it('hides the submit hint once every required field is filled in', async () => {
      fixture.detectChanges();
      await fixture.whenStable();

      component.request.fromOfficeId = '1';
      component.request.fromClientId = '10';
      component.request.fromAccountType = '2';
      component.request.fromAccountId = '22';
      component.request.toOfficeId = '1';
      component.request.toClientId = '10';
      component.request.toAccountType = '2';
      component.request.toAccountId = '22';
      component.request.transferAmount = '100';
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(
        fixture.nativeElement.querySelector('[data-testid="transfer-submit-hint"]'),
      ).toBeNull();
    });
  });

  it('keeps the account passed in the link', async () => {
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.request.fromClientId).toBe('10');
    expect(component.request.fromAccountId).toBe('22');
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('#transfer-from-client-select').textContent,
    ).toContain('John Doe');
  });

  it('lists loan accounts when the link asks for a loan', () => {
    activatedRouteQueryParams['fromAccountType'] = '1';
    fixture.detectChanges();

    expect(component.fromAccounts().map((account) => account.id)).toEqual([11]);
  });

  describe('choosing a different client, office or account type', () => {
    /** Picks an option the way Ionic reports it, so the model and the handler both run. */
    const pick = (field: string, value: unknown) => {
      if (field.endsWith('ClientId')) {
        fixture.debugElement
          .query(By.css(`app-searchable-select[name="${field}"]`))
          .componentInstance.select({ value: String(value), label: `Client ${value}` });
        fixture.detectChanges();
        return;
      }
      const select = fixture.nativeElement.querySelector(`ion-select[name="${CSS.escape(field)}"]`);
      select.value = value;
      select.dispatchEvent(new CustomEvent('ionChange', { detail: { value } }));
      fixture.detectChanges();
    };
    const submitButton = () => fixture.nativeElement.querySelector('ion-button[type="submit"]');
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };

    beforeEach(async () => {
      await settle();
      Object.assign(component.request, {
        fromOfficeId: 1,
        fromClientId: 10,
        fromAccountType: '2',
        fromAccountId: 22,
        toOfficeId: 1,
        toClientId: 10,
        toAccountType: '2',
        toAccountId: 33,
        transferAmount: '100',
      });
      fixture.componentRef.injector.get(ChangeDetectorRef).markForCheck();
      await settle();
    });

    it('starts from a form that can be submitted', () => {
      expect(submitButton().disabled).toBe(false);
    });

    it.each(['from', 'to'] as const)(
      'drops the %s account of the previous client',
      async (side) => {
        pick(`${side}ClientId`, 20);
        await settle();

        expect(clientServiceSpy.getClientsClientIdAccounts).toHaveBeenLastCalledWith(20);
        expect(component.request[`${side}AccountId`]).toBeUndefined();
        expect(submitButton().disabled).toBe(true);
      },
    );

    it.each(['from', 'to'] as const)('drops the %s account when its type changes', async (side) => {
      pick(`${side}AccountType`, '1');
      await settle();

      expect(component.request[`${side}AccountId`]).toBeUndefined();
      expect(submitButton().disabled).toBe(true);
    });

    it.each(['from', 'to'] as const)(
      'drops the %s client and account when the office changes',
      async (side) => {
        pick(`${side}OfficeId`, 2);
        await settle();

        expect(component.request[`${side}ClientId`]).toBeUndefined();
        expect(component.request[`${side}AccountId`]).toBeUndefined();
        expect(submitButton().disabled).toBe(true);
      },
    );

    it('ignores the accounts of a client that is no longer selected', () => {
      const answers: Record<number, Subject<unknown>> = { 20: new Subject(), 30: new Subject() };
      clientServiceSpy.getClientsClientIdAccounts.mockImplementation(
        (id: number) => answers[id] as unknown as Observable<never>,
      );
      pick('fromClientId', 20);
      pick('fromClientId', 30);

      answers[30].next({ savingsAccounts: [{ id: 300 }] });
      answers[20].next({ savingsAccounts: [{ id: 200 }] });

      expect(component.fromAccounts().map((account) => account.id)).toEqual([300]);
    });
  });
});
