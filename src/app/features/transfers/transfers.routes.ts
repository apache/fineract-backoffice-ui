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

import { permissionGuard } from '../../core/guards/permission.guard';
import { Routes } from '@angular/router';
import { authGuard } from '../../core/guards/auth.guard';

export const TRANSFERS_ROUTES: Routes = [
  {
    path: 'account-transfer',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: 'CREATE_ACCOUNTTRANSFER' },
    loadComponent: () =>
      import('./account-transfer-form.component').then((m) => m.AccountTransferFormComponent),
  },
  {
    path: 'standing-instructions',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: 'READ_STANDINGINSTRUCTION' },
    loadComponent: () =>
      import('./standing-instructions-list.component').then(
        (m) => m.StandingInstructionsListComponent,
      ),
  },
  {
    path: 'standing-instructions/create',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: 'CREATE_STANDINGINSTRUCTION' },
    loadComponent: () =>
      import('./standing-instruction-form.component').then(
        (m) => m.StandingInstructionFormComponent,
      ),
  },
  {
    path: 'standing-instructions/edit/:id',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: 'UPDATE_STANDINGINSTRUCTION' },
    loadComponent: () =>
      import('./standing-instruction-form.component').then(
        (m) => m.StandingInstructionFormComponent,
      ),
  },
  {
    path: 'standing-instructions/history',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: 'READ_STANDINGINSTRUCTION' },
    loadComponent: () =>
      import('./standing-instruction-history.component').then(
        (m) => m.StandingInstructionHistoryComponent,
      ),
  },
  {
    path: 'history/:id',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: 'READ_ACCOUNTTRANSFER' },
    loadComponent: () =>
      import('./account-transfer-detail.component').then((m) => m.AccountTransferDetailComponent),
  },
  {
    path: 'history',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: 'READ_ACCOUNTTRANSFER' },
    loadComponent: () =>
      import('./account-transfers-list.component').then((m) => m.AccountTransfersListComponent),
  },
];
