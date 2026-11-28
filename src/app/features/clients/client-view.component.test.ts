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

/* eslint-disable @typescript-eslint/no-explicit-any */
/// <reference types="vitest/globals" />

import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  CLIENT_TAB,
  ClientViewComponent,
  type ClientLoanAccountRow,
} from './client-view.component';
import {
  ClientService,
  NotesService,
  ClientsAddressService,
  DocumentsService,
  ClientFamilyMemberService,
  ClientIdentifierService,
  ShareAccountService,
} from '../../api';
import { AuthService } from '../../core/services/auth.service';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { SKIP_ERROR_TOAST } from '../../core/http/http-context';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { signal } from '@angular/core';
import { provideIonicTesting } from '../../testing/ionic-testing';
import { createSpyObj, SpyObj } from '../../testing/mocks';
import { provideTranslateTesting } from '../../testing/i18n-testing';
import { CLIENT_IMAGE_API, type ClientImageUploadEvent } from '../../core/adapters';
import { NotificationService } from '../../core/services/notification.service';
import { DialogService } from '../../core/services/dialog.service';
import { ViewportService } from '../../core/services/viewport.service';
import { RequiresPermissionDirective } from '../../shared/directives/requires-permission.directive';
import { By } from '@angular/platform-browser';

describe('ClientViewComponent', () => {
  let component: ClientViewComponent;
  let fixture: ComponentFixture<ClientViewComponent>;
  let clientServiceSpy: SpyObj<ClientService>;
  let notesServiceSpy: SpyObj<NotesService>;
  let addressServiceSpy: SpyObj<ClientsAddressService>;
  let documentServiceSpy: SpyObj<DocumentsService>;
  let familyMemberServiceSpy: SpyObj<ClientFamilyMemberService>;
  let identifierServiceSpy: SpyObj<ClientIdentifierService>;
  let authServiceSpy: SpyObj<AuthService>;
  let shareAccountServiceSpy: SpyObj<ShareAccountService>;
  let routerSpy: Router;
  const viewport = { isMobile: signal(false), isCoarsePointer: signal(false) };
  let clientImageApi: {
    get: ReturnType<typeof vi.fn>;
    upload: ReturnType<typeof vi.fn>;
    remove: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    clientImageApi = {
      get: vi.fn().mockReturnValue(of(null)),
      upload: vi.fn().mockReturnValue(of({ type: 'done' })),
      remove: vi.fn().mockReturnValue(of(undefined)),
    };
    clientServiceSpy = createSpyObj(['getClientsClientId', 'getClientsClientIdAccounts']);
    notesServiceSpy = createSpyObj([
      'postResourceTypeResourceIdNotes',
      'getResourceTypeResourceIdNotes',
    ]);
    addressServiceSpy = createSpyObj(['getClientClientidAddresses']);
    documentServiceSpy = createSpyObj(['getEntityTypeEntityIdDocuments']);
    familyMemberServiceSpy = createSpyObj(['getClientsClientIdFamilymembers']);
    identifierServiceSpy = createSpyObj(['getClientsClientIdIdentifiers']);

    shareAccountServiceSpy = createSpyObj(['getAccountsType']);
    shareAccountServiceSpy.getAccountsType.mockReturnValue(of({ pageItems: [] }) as any);

    authServiceSpy = Object.assign(createSpyObj<AuthService>(['hasPermission']), {
      currentUser: signal({
        username: 'mifos',
        base64EncodedAuthenticationKey: 'key',
        authenticated: true,
        officeId: 1,
        officeName: 'Head Office',
        userId: 1,
        permissions: ['ALL_FUNCTIONS'],
      }),
    });
    authServiceSpy.hasPermission.mockReturnValue(true);

    await TestBed.configureTestingModule({
      imports: [ClientViewComponent],
      providers: [
        ...provideTranslateTesting(),
        provideIonicTesting(),
        provideNoopAnimations(),
        { provide: ClientService, useValue: clientServiceSpy },
        { provide: NotesService, useValue: notesServiceSpy },
        { provide: ClientsAddressService, useValue: addressServiceSpy },
        { provide: DocumentsService, useValue: documentServiceSpy },
        { provide: ClientFamilyMemberService, useValue: familyMemberServiceSpy },
        { provide: ClientIdentifierService, useValue: identifierServiceSpy },
        { provide: AuthService, useValue: authServiceSpy },
        { provide: ShareAccountService, useValue: shareAccountServiceSpy },
        { provide: CLIENT_IMAGE_API, useValue: clientImageApi },
        // Pinned, not left to jsdom (which has no matchMedia): a mouse unless a test says otherwise.
        { provide: ViewportService, useValue: viewport },
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of({
              get: (key: string) => (key === 'id' ? '123' : null),
            }),
          },
        },
      ],
    }).compileComponents();

    clientServiceSpy.getClientsClientId.mockReturnValue(
      of({
        id: 123,
        accountNo: 'CL00123',
        displayName: 'John Doe',
        firstname: 'John',
        lastname: 'Doe',
        officeName: 'Head Office',
        activationDate: [2026, 5, 30] as any,
        timeline: { submittedOnDate: [2026, 5, 1] } as any,
      }) as any,
    );

    clientServiceSpy.getClientsClientIdAccounts.mockReturnValue(
      of({
        loanAccounts: [] as any,
        savingsAccounts: [] as any,
      }) as any,
    );

    addressServiceSpy.getClientClientidAddresses.mockReturnValue(of([]) as any);
    documentServiceSpy.getEntityTypeEntityIdDocuments.mockReturnValue(of([]) as any);
    familyMemberServiceSpy.getClientsClientIdFamilymembers.mockReturnValue(of([]) as any);
    identifierServiceSpy.getClientsClientIdIdentifiers.mockReturnValue(of([]) as any);
    notesServiceSpy.getResourceTypeResourceIdNotes.mockReturnValue(of([]) as any);

    routerSpy = TestBed.inject(Router);
    vi.spyOn(routerSpy, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(ClientViewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should load client details and accounts on init', () => {
    const [id, , observe, reportProgress, options] =
      clientServiceSpy.getClientsClientId.mock.calls[0];
    expect(id).toBe(123);
    expect(observe).toBe('body');
    expect(reportProgress).toBe(false);
    // The screen renders a failed load itself, so the global toast must not also report it.
    expect(options?.context?.get(SKIP_ERROR_TOAST)).toBe(true);
    expect(clientServiceSpy.getClientsClientIdAccounts).toHaveBeenCalledWith(123);
    expect(component.client()?.displayName).toBe('John Doe');
    expect(component.loadError()).toBeNull();
  });

  it('shows the activation and submitted dates as dates, without a time or time zone', () => {
    fixture.detectChanges();

    const valueFor = (label: string) =>
      Array.from(fixture.nativeElement.querySelectorAll('.detail-item') as NodeListOf<Element>)
        .find((el) => el.querySelector('.label')?.textContent?.includes(label))
        ?.querySelector('.value')
        ?.textContent?.trim();

    expect(valueFor('COMMON.ACTIVATION_DATE')).toBe(new Date(2026, 4, 30).toLocaleDateString());
    expect(valueFor('CLIENTS.TIMELINE_SUBMITTED')).toBe(new Date(2026, 4, 1).toLocaleDateString());
  });

  describe('saved contact and identification fields', () => {
    function showProfile(fields: {
      mobileNo?: string | null;
      dateOfBirth?: string | readonly number[] | null;
    }) {
      const response = { id: 123, displayName: 'Synthetic Client', ...fields };
      component.client.set(response);
      fixture.detectChanges();
    }
    const value = (id: string) =>
      Array.from(fixture.nativeElement.querySelectorAll('[data-testid]') as NodeListOf<Element>)
        .find((element) => element.getAttribute('data-testid') === id)
        ?.textContent?.trim();

    it('shows the saved phone and array DOB without opening the editor', () => {
      showProfile({ mobileNo: '+1 202 555 0147', dateOfBirth: [1990, 5, 15] });
      expect(value('client-mobile-number')).toBe('+1 202 555 0147');
      expect(value('client-date-of-birth')).toBe(new Date(1990, 4, 15).toLocaleDateString());
      expect(routerSpy.navigate).not.toHaveBeenCalled();
    });
    it('preserves an ISO calendar day in the displayed birthday', () => {
      showProfile({ mobileNo: '+1 202 555 0147', dateOfBirth: '1990-05-15' });
      expect(value('client-date-of-birth')).toBe(new Date(1990, 4, 15).toLocaleDateString());
    });
    it.each([{}, { mobileNo: null, dateOfBirth: null }, { mobileNo: '', dateOfBirth: [] }])(
      'shows placeholders for missing optional contact fields: %j',
      (fields) => {
        showProfile(fields);
        expect(value('client-mobile-number')).toBe('—');
        expect(value('client-date-of-birth')).toBe('—');
      },
    );
    it('does not retain the previous record phone or DOB after replacement', () => {
      showProfile({ mobileNo: '+1 202 555 0147', dateOfBirth: [1990, 5, 15] });
      showProfile({});
      expect(value('client-mobile-number')).toBe('—');
      expect(value('client-date-of-birth')).toBe('—');
    });
  });

  /**
   * The rest of #794: the codes, the legal form, the staff member and the groups, none of which
   * this page mentioned, plus the summary that saved opening four tabs to add rows up by eye.
   */
  describe('identification, membership and the accounts overview', () => {
    const value = (id: string) =>
      (
        fixture.nativeElement.querySelector(`[data-testid="${CSS.escape(id)}"]`) as Element | null
      )?.textContent
        ?.replaceAll(/\s+/g, ' ')
        .trim();

    function show(fields: Record<string, unknown>): void {
      component.client.set({ id: 123, displayName: 'Synthetic Client', ...fields } as any);
      fixture.detectChanges();
    }

    /**
     * `CodeValueData` labels itself with `name`; `EnumOptionData` with `value`. Reading one for
     * the other is how #862 shipped a column of `[object Object]`, so both are asserted on a
     * payload shaped the way the platform sends it.
     */
    it('reads a code by its name and an enum by its value', () => {
      show({
        gender: { id: 21, name: 'Female' },
        clientType: { id: 31, name: 'Individual' },
        clientClassification: { id: 41, name: 'Rural' },
        legalForm: { id: 1, code: 'legalFormType.person', value: 'PERSON' },
      });

      expect(value('client-gender')).toBe('Female');
      expect(value('client-type')).toBe('Individual');
      expect(value('client-classification')).toBe('Rural');
      expect(value('client-legal-form')).toBe('PERSON');
    });

    /**
     * The row was the literal word "Person" for every client, so an Entity was labelled a
     * person on its own details page.
     */
    it('does not call an entity a person', () => {
      show({ legalForm: { id: 2, code: 'legalFormType.entity', value: 'ENTITY' } });
      expect(value('client-legal-form')).toBe('ENTITY');
    });

    it.each([{}, { gender: null, clientType: null, clientClassification: null, legalForm: null }])(
      'shows a placeholder rather than an empty cell: %j',
      (fields) => {
        show(fields);
        expect(value('client-gender')).toBe('—');
        expect(value('client-type')).toBe('—');
        expect(value('client-classification')).toBe('—');
        expect(value('client-legal-form')).toBe('—');
      },
    );

    it('lists every group the client belongs to, each as a link to it', () => {
      show({
        groups: [
          { id: 7, name: 'Mahila Mandal A' },
          { id: 8, name: 'Sunrise JLG' },
        ],
      });

      expect(value('client-group-7')).toBe('Mahila Mandal A');
      expect(value('client-group-8')).toBe('Sunrise JLG');
      const link = fixture.nativeElement.querySelector('[data-testid="client-group-7"]');
      expect(link.tagName.toLowerCase()).toBe('a');
      expect(link.getAttribute('href')).toBe('/groups/view/7');
    });

    /** The number still shows; only the link is withheld, as elsewhere on this page. */
    it('shows a group without a link to a reader who cannot open it', () => {
      authServiceSpy.hasPermission.mockImplementation(
        (permission: string | string[]) => permission !== 'READ_GROUP',
      );
      show({ groups: [{ id: 7, name: 'Mahila Mandal A' }] });

      const cell = fixture.nativeElement.querySelector('[data-testid="client-group-7"]');
      expect(cell.tagName.toLowerCase()).toBe('span');
      expect(cell.textContent.trim()).toBe('Mahila Mandal A');
    });

    it('says so when there is no group', () => {
      show({ groups: [] });
      expect(value('client-groups')).toBe('CLIENTS.NO_GROUPS');
    });

    describe('the accounts overview', () => {
      function showAccounts(loanAccounts: unknown[], savingsAccounts: unknown[] = []): void {
        component.loanAccounts.set(loanAccounts as ClientLoanAccountRow[]);
        component.savingsAccounts.set(savingsAccounts as any);
        fixture.detectChanges();
      }

      const INR = { currency: { code: 'INR' } };

      it('counts the active accounts of each type and totals what the platform reports', () => {
        showAccounts(
          [
            { id: 1, ...INR, status: { active: true }, loanBalance: 1200.5 },
            { id: 2, ...INR, status: { active: false }, loanBalance: 0 },
          ],
          [
            {
              id: 3,
              ...INR,
              depositType: { id: 100 },
              status: { active: true },
              accountBalance: 400,
            },
            {
              id: 4,
              ...INR,
              depositType: { id: 200 },
              status: { active: true },
              accountBalance: 5000,
            },
          ],
        );

        expect(value(`overview-count-${CLIENT_TAB.loans}`)).toBe('1 / 2');
        expect(value(`overview-amount-${CLIENT_TAB.loans}`)).toBe('1,200.50');
        expect(value(`overview-count-${CLIENT_TAB.savings}`)).toBe('1 / 1');
        expect(value(`overview-amount-${CLIENT_TAB.savings}`)).toBe('400.00');
        // The fixed deposit lands under Deposits, not under Savings, as the tabs do.
        expect(value(`overview-count-${CLIENT_TAB.deposits}`)).toBe('1 / 1');
        expect(value(`overview-amount-${CLIENT_TAB.deposits}`)).toBe('5,000.00');
      });

      /**
       * 500 USD plus 500 INR is 1000 of nothing. A wrong total on a summary card is worse than
       * an absent one, and the per-account tables below still show each balance with its symbol.
       */
      it('declines to total accounts held in different currencies', () => {
        showAccounts([
          { id: 1, currency: { code: 'INR' }, status: { active: true }, loanBalance: 500 },
          { id: 2, currency: { code: 'USD' }, status: { active: true }, loanBalance: 500 },
        ]);

        expect(value(`overview-count-${CLIENT_TAB.loans}`)).toBe('2 / 2');
        expect(value(`overview-amount-${CLIENT_TAB.loans}`)).toBe('—');
      });

      it('reads a missing balance as zero rather than printing nothing', () => {
        showAccounts([{ id: 1, ...INR, status: { active: true } }]);
        expect(value(`overview-amount-${CLIENT_TAB.loans}`)).toBe('0.00');
      });

      /**
       * The row names its type and nothing more. It was a button that switched tabs, which
       * duplicated the tab above it and collided with the New Account menu's "Loan Account" on
       * accessible name.
       */
      it('names each type without adding a second control for it', () => {
        showAccounts([{ id: 1, ...INR, status: { active: true }, loanBalance: 10 }]);

        const overview = fixture.nativeElement.querySelector(
          '[data-testid="client-accounts-overview"]',
        );
        expect(overview.textContent).toContain('CLIENTS.LOAN_ACCOUNTS');
        expect(overview.querySelectorAll('ion-button')).toHaveLength(0);
      });
    });
  });

  describe('failed load', () => {
    /**
     * A fresh instance, not the shared `fixture`/`component` from the outer `beforeEach` — that
     * one has already loaded successfully by the time a test body runs, and reusing it here
     * would leave `client()` holding stale data from that earlier success rather than exercising
     * what a first visit to a bad id actually renders.
     */
    function createFailingInstance(status: number): ComponentFixture<ClientViewComponent> {
      clientServiceSpy.getClientsClientId.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status })),
      );
      const freshFixture = TestBed.createComponent(ClientViewComponent);
      freshFixture.detectChanges();
      return freshFixture;
    }

    it('shows a not-found state and offers to go back for a 404', () => {
      const freshFixture = createFailingInstance(404);
      const freshComponent = freshFixture.componentInstance;

      expect(freshComponent.loadError()).toBe('not-found');
      expect(freshComponent.client()).toBeNull();

      const errorState = freshFixture.nativeElement.querySelector(
        '[data-testid="client-load-error"]',
      );
      expect(errorState).not.toBeNull();
      // `provideTranslateTesting()` has no loader in this spec, so the key itself renders — this
      // confirms the not-found branch is wired to the right translation key.
      expect(errorState.textContent).toContain('CLIENTS.ERRORS.NOT_FOUND');

      freshFixture.nativeElement.querySelector('[data-testid="client-load-error-action"]').click();
      expect(routerSpy.navigate).toHaveBeenCalledWith(['/clients']);
    });

    it('shows a not-found state for a 403 as well, without revealing which is true', () => {
      const freshComponent = createFailingInstance(403).componentInstance;
      expect(freshComponent.loadError()).toBe('not-found');
    });

    it('offers a retry rather than a not-found state for a transient failure', () => {
      const freshFixture = createFailingInstance(500);
      const freshComponent = freshFixture.componentInstance;
      expect(freshComponent.loadError()).toBe('failed');

      clientServiceSpy.getClientsClientId.mockReturnValue(
        of({
          id: 123,
          accountNo: 'CL00123',
          displayName: 'John Doe',
          officeName: 'Head Office',
        } as any),
      );
      freshFixture.nativeElement.querySelector('[data-testid="client-load-error-action"]').click();
      freshFixture.detectChanges();

      expect(freshComponent.loadError()).toBeNull();
      expect(freshComponent.client()?.displayName).toBe('John Doe');
    });
  });

  it('renders loan principals from the client accounts response, including zero and missing values', () => {
    const loanAccounts: ClientLoanAccountRow[] = [
      { id: 1, accountNo: 'L001', originalLoan: 88_888, currency: { displaySymbol: '$' } },
      { id: 2, accountNo: 'L002', originalLoan: 0, currency: { displaySymbol: '$' } },
      { id: 3, accountNo: 'L003', currency: { displaySymbol: '$' } },
    ];
    clientServiceSpy.getClientsClientIdAccounts.mockReturnValue(
      // The generated spy selects the HttpEvent overload; the fixtures above remain typed.
      of({ loanAccounts, savingsAccounts: [] }) as any,
    );

    component.loadClientAccounts();
    component.onTabChange(CLIENT_TAB.loans);
    fixture.detectChanges();

    const cells = Array.from(
      fixture.nativeElement.querySelectorAll('td.cdk-column-principal'),
      (cell: Element) => cell.textContent?.trim(),
    );
    expect(cells).toEqual(['$ 88,888.00', '$ 0.00', '—']);
  });

  describe('empty account tabs', () => {
    for (const { tab, testId, permission } of [
      {
        tab: CLIENT_TAB.savings,
        testId: 'client-create-savings-account',
        permission: 'CREATE_SAVINGSACCOUNT',
      },
      {
        tab: CLIENT_TAB.loans,
        testId: 'client-create-loan-account',
        permission: 'CREATE_LOAN',
      },
    ]) {
      it(`disables the ${tab} action without ${permission}`, () => {
        authServiceSpy.hasPermission.mockReturnValue(false);
        component.onTabChange(tab);
        fixture.detectChanges();

        const button = fixture.nativeElement.querySelector(`[data-testid="${CSS.escape(testId)}"]`);
        expect(button).not.toBeNull();
        expect(button.disabled).toBe(true);
        expect(button.getAttribute('aria-disabled')).toBe('true');
        expect(authServiceSpy.hasPermission).toHaveBeenCalledWith(permission, false);
      });

      it(`removes the ${tab} empty-state action when accounts arrive`, () => {
        component.onTabChange(tab);
        fixture.detectChanges();
        expect(
          fixture.nativeElement.querySelector(`[data-testid="${CSS.escape(testId)}"]`).disabled,
        ).toBe(false);

        clientServiceSpy.getClientsClientIdAccounts.mockReturnValue(
          of({
            savingsAccounts: [{ id: 2, accountNo: 'S002', depositType: { id: 100 } }],
            loanAccounts: [{ id: 3, accountNo: 'L003' }],
          }) as any,
        );
        component.loadClientAccounts();
        fixture.detectChanges();

        expect(
          fixture.nativeElement.querySelector(`[data-testid="${CSS.escape(testId)}"]`),
        ).toBeNull();
        expect(fixture.nativeElement.querySelector('table')).not.toBeNull();
      });
    }

    it('offers a contextual action to create a savings account', () => {
      component.onTabChange(CLIENT_TAB.savings);
      fixture.detectChanges();

      fixture.nativeElement.querySelector('[data-testid="client-create-savings-account"]').click();

      expect(routerSpy.navigate).toHaveBeenCalledWith(['/products/savings-accounts/create'], {
        queryParams: { clientId: 123 },
      });
    });

    it('offers a contextual action to create a loan', () => {
      component.onTabChange(CLIENT_TAB.loans);
      fixture.detectChanges();

      fixture.nativeElement.querySelector('[data-testid="client-create-loan-account"]').click();

      expect(routerSpy.navigate).toHaveBeenCalledWith(['/loans/create'], {
        queryParams: { clientId: 123 },
      });
    });
  });

  describe('deposit accounts', () => {
    /**
     * The platform returns savings, fixed deposits and recurring deposits in one array, told
     * apart only by `depositType.id` — 100, 200 and 300, confirmed by opening one of each against
     * a running Fineract. Before this split all three were listed as savings accounts and linked
     * to the savings screen.
     */
    beforeEach(() => {
      clientServiceSpy.getClientsClientIdAccounts.mockReturnValue(
        of({
          loanAccounts: [] as any,
          savingsAccounts: [
            { id: 2, accountNo: '2', depositType: { id: 100, value: 'Savings' } },
            { id: 6, accountNo: '6', depositType: { id: 200, value: 'Fixed Deposit' } },
            { id: 7, accountNo: '7', depositType: { id: 300, value: 'Recurring Deposit' } },
          ] as any,
        }) as any,
      );
      component.loadClientAccounts();
    });

    it('keeps only true savings on the savings tab', () => {
      expect(component.plainSavingsAccounts().map((account) => account.id)).toEqual([2]);
    });

    it('separates fixed from recurring deposits', () => {
      expect(component.fixedDepositAccounts().map((account) => account.id)).toEqual([6]);
      expect(component.recurringDepositAccounts().map((account) => account.id)).toEqual([7]);
    });

    it('treats an account with no deposit type as savings, which is what it is', () => {
      clientServiceSpy.getClientsClientIdAccounts.mockReturnValue(
        of({ savingsAccounts: [{ id: 11, accountNo: '11' }] as any }) as any,
      );
      component.loadClientAccounts();

      expect(component.plainSavingsAccounts().map((account) => account.id)).toEqual([11]);
    });
  });

  describe('share accounts', () => {
    beforeEach(() => {
      shareAccountServiceSpy.getAccountsType.mockReturnValue(
        of({
          pageItems: [
            { id: 1, accountNo: '000000001', clientId: 123, productName: 'Shares' },
            { id: 2, accountNo: '000000002', clientId: 999, productName: 'Shares' },
          ],
        }) as any,
      );
    });

    it('is not fetched until the tab is opened', () => {
      component.loadClientAccounts();

      // Most visits to a client never open this tab, and the request is not free.
      expect(shareAccountServiceSpy.getAccountsType).not.toHaveBeenCalled();
    });

    it('shows only the accounts belonging to this client', () => {
      component.onTabChange(CLIENT_TAB.shares);

      expect(component.shareAccounts().map((account) => account.id)).toEqual([1]);
    });

    it('does not refetch when the tab is opened again', () => {
      component.onTabChange(CLIENT_TAB.shares);
      component.onTabChange(CLIENT_TAB.details);
      component.onTabChange(CLIENT_TAB.shares);

      expect(shareAccountServiceSpy.getAccountsType).toHaveBeenCalledTimes(1);
    });

    describe('with no share accounts', () => {
      beforeEach(() => {
        shareAccountServiceSpy.getAccountsType.mockReturnValue(of({ pageItems: [] }) as any);
      });

      it('offers a contextual action to create a share account', () => {
        component.onTabChange(CLIENT_TAB.shares);
        fixture.detectChanges();

        fixture.nativeElement.querySelector('[data-testid="client-create-share-account"]').click();

        expect(routerSpy.navigate).toHaveBeenCalledWith(['/products/shares/create'], {
          queryParams: { clientId: 123 },
        });
      });

      it('disables the action without CREATE_SHAREACCOUNT', () => {
        authServiceSpy.hasPermission.mockReturnValue(false);
        component.onTabChange(CLIENT_TAB.shares);
        fixture.detectChanges();

        const button = fixture.nativeElement.querySelector(
          '[data-testid="client-create-share-account"]',
        );
        expect(button.disabled).toBe(true);
        expect(authServiceSpy.hasPermission).toHaveBeenCalledWith('CREATE_SHAREACCOUNT', false);
      });
    });
  });

  describe('client screens reachable from the page', () => {
    it('opens the client charges', () => {
      component.onViewCharges();

      expect(routerSpy.navigate).toHaveBeenCalledWith(['/clients', 123, 'charges']);
    });

    it('opens the client collateral', () => {
      component.onViewCollateral();

      expect(routerSpy.navigate).toHaveBeenCalledWith(['/clients', 123, 'collaterals']);
    });

    it('opens a new share account pre-filled with the client', () => {
      component.onCreateShare();

      expect(routerSpy.navigate).toHaveBeenCalledWith(['/products/shares/create'], {
        queryParams: { clientId: 123 },
      });
    });
  });

  /**
   * Issue #796. The menu items themselves live in the Actions popover's template, which jsdom
   * never renders; their gating and visibility are asserted in `e2e/client-photo.spec.ts`.
   */
  describe('client photo', () => {
    const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    let notifications: NotificationService;
    let drawImage: ReturnType<typeof vi.fn>;

    /** Loads the client again, as `GET /clients/{id}` would answer with or without a photo. */
    function reloadWith(imagePresent: boolean | undefined): void {
      clientServiceSpy.getClientsClientId.mockReturnValue(
        of({ id: 123, displayName: 'John Doe', imagePresent }) as any,
      );
      component.loadClientData();
      fixture.detectChanges();
    }

    /** A `change` event from the hidden input, carrying `file`. */
    function choose(file: File): { event: Event; input: HTMLInputElement } {
      const input = fixture.nativeElement.querySelector(
        '[data-testid="client-photo-input"]',
      ) as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      return { event: { target: input } as unknown as Event, input };
    }

    const PHOTO = 'data:image/png;base64,iVBORw0KGgo=';
    const byTestId = (id: string) =>
      fixture.nativeElement.querySelector(
        `[data-testid="${CSS.escape(id)}"]`,
      ) as HTMLElement | null;

    const png = (size = 64) => {
      const bytes = new Uint8Array(size);
      bytes.set(PNG_HEAD);
      return new File([bytes], 'portrait.jpg', { type: 'image/jpeg' });
    };

    beforeEach(() => {
      notifications = TestBed.inject(NotificationService);
      vi.spyOn(notifications, 'error').mockResolvedValue();
      vi.spyOn(notifications, 'success').mockResolvedValue();
      // jsdom has neither an image decoder nor a drawing canvas; every photo goes through both.
      vi.stubGlobal(
        'createImageBitmap',
        vi.fn().mockResolvedValue({ width: 200, height: 200, close: () => undefined }),
      );
      drawImage = vi.fn();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
        drawImage,
      } as unknown as CanvasRenderingContext2D);
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
        callback: BlobCallback,
        type?: string,
      ) {
        callback(new Blob([new Uint8Array([1, 2, 3])], { type }));
      });
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('takes `imagePresent` from the client, which the generated model does not declare', () => {
      expect(component.photoPresent()).toBe(false);

      reloadWith(true);
      expect(component.photoPresent()).toBe(true);

      reloadWith(undefined);
      expect(component.photoPresent()).toBe(false);
    });

    it('asks for no photo when the client has none, and shows the initials', () => {
      expect(clientImageApi.get).not.toHaveBeenCalled();
      expect(byTestId('client-avatar')).not.toBeNull();
      expect(byTestId('client-avatar-img')).toBeNull();
      expect(byTestId('client-avatar-initials')?.textContent?.trim()).toBe('JD');
    });

    it('shows the photo when the client has one, asking for twice the rendered size', () => {
      clientImageApi.get.mockReturnValue(of(PHOTO));

      reloadWith(true);

      expect(clientImageApi.get).toHaveBeenCalledWith(123, { maxWidth: 128, maxHeight: 128 });
      const img = byTestId('client-avatar-img') as HTMLImageElement;
      expect(img.getAttribute('src')).toBe(PHOTO);
      expect(img.getAttribute('alt')).toBe('CLIENTS.PHOTO.ALT');
      expect(byTestId('client-avatar-initials')).toBeNull();
    });

    it('falls back quietly to the initials when the photo cannot be read', () => {
      clientImageApi.get.mockReturnValue(of(null));

      reloadWith(true);

      expect(clientImageApi.get).toHaveBeenCalledTimes(1);
      expect(byTestId('client-avatar-img')).toBeNull();
      expect(byTestId('client-avatar-initials')).not.toBeNull();
    });

    it('falls back to the initials when the browser cannot draw the photo it was given', () => {
      clientImageApi.get.mockReturnValue(of(PHOTO));
      reloadWith(true);

      byTestId('client-avatar-img')!.dispatchEvent(new Event('error'));
      fixture.detectChanges();

      expect(component.photo()).toBeNull();
      expect(byTestId('client-avatar-img')).toBeNull();
      expect(byTestId('client-avatar-initials')).not.toBeNull();
    });

    it('does not read the photo again when the same client is reloaded after a command', () => {
      reloadWith(true);
      reloadWith(true);

      expect(clientImageApi.get).toHaveBeenCalledTimes(1);
    });

    it('never paints a previous client’s photo on the one now open', () => {
      const slowRead = new Subject<string | null>();
      clientImageApi.get.mockReturnValue(slowRead);
      reloadWith(true);

      // The route moves to client 456, which has no photo, before 123's read answers.
      component.clientId.set(456);
      clientServiceSpy.getClientsClientId.mockReturnValue(
        of({ id: 456, displayName: 'Ada Lovelace' }) as any,
      );
      component.loadClientData();
      slowRead.next(PHOTO);
      fixture.detectChanges();

      expect(component.photo()).toBeNull();
      expect(byTestId('client-avatar-img')).toBeNull();
      expect(byTestId('client-avatar-initials')?.textContent?.trim()).toBe('AL');
    });

    it('drops the previous client’s photo at once when moving to another client with one', () => {
      clientImageApi.get.mockReturnValueOnce(of(PHOTO)).mockReturnValueOnce(new Subject());
      reloadWith(true);
      expect(component.photo()).toBe(PHOTO);

      component.clientId.set(456);
      clientServiceSpy.getClientsClientId.mockReturnValue(
        of({ id: 456, displayName: 'Ada Lovelace', imagePresent: true }) as any,
      );
      component.loadClientData();
      fixture.detectChanges();

      expect(clientImageApi.get).toHaveBeenLastCalledWith(456, expect.any(Object));
      expect(component.photo()).toBeNull();
    });

    /**
     * "Take Photo" itself lives in the popover's template, which jsdom never renders; that it is
     * offered only on a touch device, and only with CREATE_CLIENTIMAGE, is asserted in
     * `e2e/client-photo.spec.ts` with an emulated phone. What is asserted here is the camera input
     * the item opens, and that its photos take the same road as every other.
     */
    describe('taking a photo with the camera', () => {
      const cameraInput = () => byTestId('client-camera-input') as HTMLInputElement | null;

      afterEach(() => viewport.isCoarsePointer.set(false));

      it('offers no camera input where the pointer is a mouse', () => {
        expect(cameraInput()).toBeNull();
      });

      it('adds a camera input on a touch device, asking for the rear camera and JPEG or PNG', () => {
        viewport.isCoarsePointer.set(true);
        fixture.detectChanges();

        const input = cameraInput()!;
        expect(input.getAttribute('capture')).toBe('environment');
        expect(input.getAttribute('accept')).toBe('image/jpeg,image/png');
        expect(input.getAttribute('aria-label')).toBe('CLIENTS.PHOTO.CAMERA_INPUT');
        // Upload/Replace keeps its own input, without `capture`, so the library stays reachable.
        expect(byTestId('client-photo-input')?.hasAttribute('capture')).toBe(false);
      });

      it('opens the camera input, not the file picker, from Take Photo', () => {
        viewport.isCoarsePointer.set(true);
        fixture.detectChanges();
        const camera = vi.spyOn(cameraInput()!, 'click').mockImplementation(() => undefined);
        const picker = vi.spyOn(byTestId('client-photo-input') as HTMLInputElement, 'click');

        component.onTakePhoto();

        expect(camera).toHaveBeenCalledTimes(1);
        expect(picker).not.toHaveBeenCalled();
      });

      it('does not open the camera while an upload is in flight', () => {
        viewport.isCoarsePointer.set(true);
        fixture.detectChanges();
        const camera = vi.spyOn(cameraInput()!, 'click').mockImplementation(() => undefined);
        component.photoUploading.set(true);

        component.onTakePhoto();

        expect(camera).not.toHaveBeenCalled();
      });

      it('sends a camera photo through the same checks, re-encoding and upload', async () => {
        viewport.isCoarsePointer.set(true);
        fixture.detectChanges();
        const input = cameraInput()!;
        // What a phone camera hands back: a JPEG with a camera-style name.
        const bytes = new Uint8Array(64);
        bytes.set([0xff, 0xd8, 0xff, 0xe1]);
        Object.defineProperty(input, 'files', {
          value: [new File([bytes], 'IMG_20261129_101500.jpg', { type: 'image/jpeg' })],
          configurable: true,
        });

        await component.onPhotoSelected({ target: input } as unknown as Event);
        fixture.detectChanges();

        const [clientId, sent] = clientImageApi.upload.mock.lastCall as [number, File];
        expect(clientId).toBe(123);
        expect(sent.name).toBe('photo.jpg');
        expect(sent.type).toBe('image/jpeg');
        expect(drawImage).toHaveBeenCalledTimes(1);
        expect(component.photoPresent()).toBe(true);
        expect(input.value).toBe('');
      });

      it('refuses a camera file that is not JPEG or PNG, without calling the API', async () => {
        viewport.isCoarsePointer.set(true);
        fixture.detectChanges();
        const input = cameraInput()!;
        // An HEIC capture, should a device hand one over despite `accept`.
        const heic = new Uint8Array([
          0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63,
        ]);
        Object.defineProperty(input, 'files', {
          value: [new File([heic], 'IMG_0042.heic', { type: 'image/heic' })],
          configurable: true,
        });

        await component.onPhotoSelected({ target: input } as unknown as Event);

        expect(clientImageApi.upload).not.toHaveBeenCalled();
        expect(notifications.error).toHaveBeenCalledWith('CLIENTS.PHOTO.INVALID_TYPE');
      });
    });

    it('lets a user who may only manage photos open the Actions menu', () => {
      const trigger = fixture.debugElement.query(By.css('#clientActionsMenu-trigger'));
      const codes = trigger.injector.get(RequiresPermissionDirective).appRequiresPermission();

      expect(codes).toEqual(expect.arrayContaining(['CREATE_CLIENTIMAGE', 'DELETE_CLIENTIMAGE']));
    });

    it('uploads the photo as photo.png when a PNG was named .jpg, then shows it without reloading the client', async () => {
      const loads = clientServiceSpy.getClientsClientId.mock.calls.length;
      const { event, input } = choose(png());

      await component.onPhotoSelected(event);
      fixture.detectChanges();

      const [clientId, sent] = clientImageApi.upload.mock.lastCall as [number, File];
      expect(clientId).toBe(123);
      expect(sent.name).toBe('photo.png');
      expect(sent.type).toBe('image/png');
      // Redrawn even at 200px, so no byte of the original — EXIF included — is sent.
      expect(drawImage).toHaveBeenCalledTimes(1);
      expect(sent.size).toBe(3);
      expect(component.photoPresent()).toBe(true);
      expect(component.photoVersion()).toBe(1);
      expect(component.photoUploading()).toBe(false);
      expect(clientServiceSpy.getClientsClientId.mock.calls.length).toBe(loads);
      expect(clientImageApi.get).toHaveBeenCalled();
      expect(notifications.success).toHaveBeenCalledWith('CLIENTS.PHOTO.UPLOADED');
      // Cleared, so choosing the same file again still fires `change`.
      expect(input.value).toBe('');
    });

    it('covers the avatar with a spinner while the upload is in flight, then reads the new photo', async () => {
      const upload = new Subject<ClientImageUploadEvent>();
      clientImageApi.upload.mockReturnValue(upload);
      clientImageApi.get.mockReturnValue(of(PHOTO));

      await component.onPhotoSelected(choose(png()).event);
      fixture.detectChanges();
      expect(component.photoUploading()).toBe(true);
      expect(byTestId('client-avatar-progress')).not.toBeNull();

      // Progress events change nothing a spinner shows; only `done` moves it on.
      upload.next({ type: 'progress', percent: 60 });
      expect(component.photoUploading()).toBe(true);

      upload.next({ type: 'done' });
      upload.complete();
      fixture.detectChanges();
      expect(component.photoUploading()).toBe(false);
      expect(byTestId('client-avatar-progress')).toBeNull();
      expect(byTestId('client-avatar-img')?.getAttribute('src')).toBe(PHOTO);
    });

    it('reads the photo again after a replacement, rather than keeping the old one', async () => {
      clientImageApi.get.mockReturnValue(of(PHOTO));
      reloadWith(true);
      expect(clientImageApi.get).toHaveBeenCalledTimes(1);

      await component.onPhotoSelected(choose(png()).event);
      fixture.detectChanges();

      expect(component.photoVersion()).toBe(1);
      expect(clientImageApi.get).toHaveBeenCalledTimes(2);
    });

    it('refuses a file that is not a JPEG or PNG, without calling the API', async () => {
      const pdf = new File(['%PDF-1.4'], 'scan.jpg', { type: 'image/jpeg' });

      await component.onPhotoSelected(choose(pdf).event);

      expect(clientImageApi.upload).not.toHaveBeenCalled();
      expect(notifications.error).toHaveBeenCalledWith('CLIENTS.PHOTO.INVALID_TYPE');
    });

    it('refuses a file over 5 MB, without calling the API', async () => {
      await component.onPhotoSelected(choose(png(5 * 1024 * 1024 + 1)).event);

      expect(clientImageApi.upload).not.toHaveBeenCalled();
      expect(notifications.error).toHaveBeenCalledWith('CLIENTS.PHOTO.TOO_LARGE');
    });

    it('refuses a file the browser cannot decode, without calling the API', async () => {
      vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new Error('broken')));

      await component.onPhotoSelected(choose(png()).event);

      expect(clientImageApi.upload).not.toHaveBeenCalled();
      expect(notifications.error).toHaveBeenCalledWith('CLIENTS.PHOTO.UNREADABLE');
    });

    /**
     * `errorInterceptor` toasts the failure; a second toast from the screen would repeat it. The
     * adapter spec proves the interceptor's one toast end to end.
     */
    it('leaves a failed upload to the global error toast, and clears its own progress', async () => {
      clientImageApi.upload.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 403, error: '<!doctype html>' })),
      );

      await component.onPhotoSelected(choose(png()).event);

      expect(notifications.error).not.toHaveBeenCalled();
      expect(component.photoPresent()).toBe(false);
      expect(component.photoUploading()).toBe(false);
    });

    it('removes the photo after confirmation and falls back to the initials', async () => {
      clientImageApi.get.mockReturnValue(of(PHOTO));
      reloadWith(true);
      expect(byTestId('client-avatar-img')).not.toBeNull();
      vi.spyOn(TestBed.inject(DialogService), 'confirm').mockResolvedValue(true);

      await component.onRemovePhoto();
      fixture.detectChanges();

      expect(clientImageApi.remove).toHaveBeenCalledWith(123);
      expect(component.photoPresent()).toBe(false);
      expect(byTestId('client-avatar-img')).toBeNull();
      expect(byTestId('client-avatar-initials')).not.toBeNull();
      // Nothing to read once the photo is gone.
      expect(clientImageApi.get).toHaveBeenCalledTimes(1);
      expect(notifications.success).toHaveBeenCalledWith('CLIENTS.PHOTO.REMOVED');
    });

    it('does nothing when the removal is not confirmed', async () => {
      reloadWith(true);
      vi.spyOn(TestBed.inject(DialogService), 'confirm').mockResolvedValue(false);

      await component.onRemovePhoto();

      expect(clientImageApi.remove).not.toHaveBeenCalled();
      expect(component.photoPresent()).toBe(true);
    });

    it('keeps the photo when removal fails, leaving the report to the global error toast', async () => {
      reloadWith(true);
      vi.spyOn(TestBed.inject(DialogService), 'confirm').mockResolvedValue(true);
      clientImageApi.remove.mockReturnValue(
        throwError(() => new HttpErrorResponse({ status: 403 })),
      );

      await component.onRemovePhoto();

      expect(component.photoPresent()).toBe(true);
      expect(notifications.error).not.toHaveBeenCalled();
    });
  });

  describe('teardown', () => {
    it('dismisses popovers when destroyed', () => {
      const withPopovers = component as unknown as {
        popovers: () => readonly { dismiss: () => Promise<boolean> }[];
      };
      const popovers = withPopovers.popovers();
      expect(popovers.length).toBeGreaterThan(0);
      const dismissSpies = popovers.map((popover) =>
        vi.spyOn(popover, 'dismiss').mockResolvedValue(true),
      );

      fixture.destroy();

      for (const spy of dismissSpies) {
        expect(spy).toHaveBeenCalled();
      }
    });
  });
});
