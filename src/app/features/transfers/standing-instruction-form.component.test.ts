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
import { StandingInstructionFormComponent } from './standing-instruction-form.component';
import { StandingInstructionsService, OfficesService, ClientService } from '../../api';
import { ActivatedRoute, Router } from '@angular/router';
import { of, Observable, Subject } from 'rxjs';
import { provideTranslateTesting } from '../../testing/i18n-testing';
import { provideIonicTesting } from '../../testing/ionic-testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { expectLookedUp } from '../../testing/translated-text';

describe('StandingInstructionFormComponent', () => {
  let component: StandingInstructionFormComponent;
  let fixture: ComponentFixture<StandingInstructionFormComponent>;
  let instructionsServiceSpy: SpyObj<StandingInstructionsService>;
  let officesServiceSpy: SpyObj<OfficesService>;
  let clientServiceSpy: SpyObj<ClientService>;
  let routerSpy: SpyObj<Router>;

  beforeEach(async () => {
    instructionsServiceSpy = createSpyObj([
      'getStandinginstructionsStandingInstructionId',
      'postStandinginstructions',
      'putStandinginstructionsStandingInstructionId',
    ]);
    officesServiceSpy = createSpyObj(['getOffices']);
    clientServiceSpy = createSpyObj(['getClients', 'getClientsClientIdAccounts']);
    routerSpy = createSpyObj(['navigate']);

    officesServiceSpy.getOffices.mockReturnValue(
      of([{ id: 1, name: 'Head Office' }]) as unknown as Observable<never>,
    );
    clientServiceSpy.getClients.mockReturnValue(
      of({ pageItems: [{ id: 10, displayName: 'John Doe' }] }) as unknown as Observable<never>,
    );
    clientServiceSpy.getClientsClientIdAccounts.mockReturnValue(
      of({
        savingsAccounts: [{ id: 22, accountNo: 'S01', productName: 'Savings A' }],
        loanAccounts: [{ id: 11, accountNo: 'L01', productName: 'Loan A' }],
      }) as unknown as Observable<never>,
    );

    await TestBed.configureTestingModule({
      imports: [StandingInstructionFormComponent],
      providers: [
        ...provideTranslateTesting(),
        provideIonicTesting(),
        { provide: StandingInstructionsService, useValue: instructionsServiceSpy },
        { provide: OfficesService, useValue: officesServiceSpy },
        { provide: ClientService, useValue: clientServiceSpy },
        { provide: Router, useValue: routerSpy },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: {
                get: () => null,
              },
            },
          },
        },
        provideNoopAnimations(),
      ],
    }).compileComponents();
  });

  describe('Create Mode', () => {
    beforeEach(() => {
      fixture = TestBed.createComponent(StandingInstructionFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      routerSpy.navigate.mockClear();
    });

    it('should create and load initial metadata', () => {
      expect(component).toBeTruthy();
      expect(officesServiceSpy.getOffices).toHaveBeenCalled();
      expect(component.isEditMode).toBe(false);
    });

    it('renders the transfer type options through the translation adapter', () => {
      expectLookedUp(fixture.nativeElement, [
        'CLIENTS.TRANSFER_TYPE_ACCOUNT_TRANSFER',
        'CLIENTS.TRANSFER_TYPE_LOAN_REPAYMENT',
      ]);
    });

    it('should load loan accounts when account type changes to loan', () => {
      component.request.fromClientId = '10';
      component.request.fromAccountType = '1';
      component.onAccountTypeChange('from');

      expect(clientServiceSpy.getClientsClientIdAccounts).toHaveBeenCalledWith(10);
      expect(component.fromAccounts()[0].id).toBe(11); // Loan A
    });

    it('should submit create request successfully', () => {
      instructionsServiceSpy.postStandinginstructions.mockReturnValue(
        of({}) as unknown as Observable<never>,
      );
      component.request.name = 'Test SI';
      component.request.fromOfficeId = '1';
      component.request.fromClientId = '10';
      component.request.fromAccountId = '22';
      component.request.fromAccountType = '2';
      component.request.toOfficeId = '1';
      component.request.toClientId = '10';
      component.request.toAccountId = '22';
      component.request.toAccountType = '2';
      component.request.amount = '100';
      component.validFrom = '2026-06-16';

      component.onSubmit();

      expect(instructionsServiceSpy.postStandinginstructions).toHaveBeenCalled();
      expect(routerSpy.navigate).toHaveBeenCalledWith(['/transfers/standing-instructions']);
    });

    it('should handle cancel', () => {
      component.onCancel();
      expect(routerSpy.navigate).toHaveBeenCalledWith(['/transfers/standing-instructions']);
    });
  });

  describe('Edit Mode', () => {
    it('should load standing instruction details and update successfully', async () => {
      TestBed.resetTestingModule();

      const editParamMap = {
        get: (key: string) => (key === 'id' ? '99' : null),
      };

      instructionsServiceSpy.getStandinginstructionsStandingInstructionId.mockReturnValue(
        of({
          id: 99,
          name: 'Existing SI',
          amount: 250,
          fromOffice: { id: 1 },
          fromClient: { id: 10, displayName: 'Asha Rao' },
          fromAccountType: { id: 2 },
          fromAccount: { id: 22 },
          toOffice: { id: 1 },
          toClient: { id: 10, displayName: 'Ravi Kumar' },
          toAccountType: { id: 2 },
          toAccount: { id: 22 },
          transferType: { id: 1 },
          instructionType: { id: 1 },
          priority: { id: 2 },
          recurrenceType: { id: 1 },
          recurrenceFrequency: { id: 3 },
          recurrenceInterval: 1,
          status: { id: 1 },
          validFrom: [2026, 6, 16] as unknown as number[],
        }) as unknown as Observable<never>,
      );

      instructionsServiceSpy.putStandinginstructionsStandingInstructionId.mockReturnValue(
        of({}) as unknown as Observable<never>,
      );

      await TestBed.configureTestingModule({
        imports: [StandingInstructionFormComponent],
        providers: [
          ...provideTranslateTesting(),
          provideIonicTesting(),
          { provide: StandingInstructionsService, useValue: instructionsServiceSpy },
          { provide: OfficesService, useValue: officesServiceSpy },
          { provide: ClientService, useValue: clientServiceSpy },
          { provide: Router, useValue: routerSpy },
          {
            provide: ActivatedRoute,
            useValue: {
              snapshot: {
                paramMap: editParamMap,
              },
            },
          },
          provideNoopAnimations(),
        ],
      }).compileComponents();

      fixture = TestBed.createComponent(StandingInstructionFormComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();

      expect(component.isEditMode).toBe(true);
      expect(component.instructionId).toBe(99);
      expect(
        instructionsServiceSpy.getStandinginstructionsStandingInstructionId,
      ).toHaveBeenCalledWith(99);
      expect(component.request.name).toBe('Existing SI');
      expect(component.request.fromClientId).toBe('10');
      expect(component.request.fromAccountId).toBe('22');
      expect(component.request.toAccountId).toBe('22');
      expect(component.validFrom).toBe('2026-06-16');
      await fixture.whenStable();
      fixture.detectChanges();
      const shown = (side: string) =>
        fixture.nativeElement.querySelector(
          `[data-testid="instruction-${CSS.escape(side)}-client-select"]`,
        ).textContent;
      expect(shown('from')).toContain('Asha Rao');
      expect(shown('to')).toContain('Ravi Kumar');

      component.onSubmit();
      expect(
        instructionsServiceSpy.putStandinginstructionsStandingInstructionId,
      ).toHaveBeenCalled();
    });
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
      fixture = TestBed.createComponent(StandingInstructionFormComponent);
      component = fixture.componentInstance;
      await settle();
      Object.assign(component.request, {
        name: 'Rent',
        fromOfficeId: 1,
        fromClientId: 10,
        fromAccountType: '2',
        fromAccountId: 22,
        toOfficeId: 1,
        toClientId: 10,
        toAccountType: '2',
        toAccountId: 33,
        amount: '100',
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
