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

import { InjectionToken, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import { FineractExternalAssetOwnerApi } from './fineract-external-asset-owner.api';

/** One key and value attached to a loan, or to a loan product, by an asset owner transfer. */
export interface AssetOwnerAttribute {
  readonly attributeKey: string;
  readonly attributeValue: string;
}

/**
 * The attributes a loan carries, and where they came from.
 *
 * `hasLoanLevelCopy` is the field that matters on screen. An attribute is first written against
 * the loan product and copied onto the loan when a transfer is made, so a loan can be showing
 * either the product's values or its own corrected copy. Editing is what makes the copy, and
 * until it exists a correction changes nothing a reader would notice.
 */
export interface AssetOwnerLoanAttributes {
  readonly attributes: readonly AssetOwnerAttribute[];
  readonly hasLoanLevelCopy: boolean;
  readonly copiedFromTransferId: number | null;
  readonly loanExternalId: string | null;
}

/**
 * One attribute the platform will accept, and the values it will accept for it.
 *
 * Read from `GET /external-asset-owners/loan-product/template` rather than hard-coded. The keys
 * and their values are a closed vocabulary held in the platform's own enums, and correcting an
 * attribute to anything outside it is refused with
 * `externalAssetOwnerLoanProductAttribute.invalidSettlementAttribute`. Asking the platform what
 * it accepts is the only version of this that cannot drift.
 */
export interface AssetOwnerAttributeDefinition {
  readonly attributeKey: string;
  readonly attributeValues: readonly string[];
  /** `EXCLUDED_TRANSACTION_TYPES` takes a combination; the rest take exactly one value. */
  readonly multiValue: boolean;
}

/**
 * Application contract for the external asset owner attributes Fineract added recently.
 *
 * Scoped to the attribute operations the UI had no path to. Searching owners, listing transfers
 * and reading their journal entries already work through the generated client in
 * `features/fintech`, and migrating those is ADR 0006's backlog rather than this port's job.
 */
export interface ExternalAssetOwnerApi {
  /** The keys and values the platform will accept. */
  getAttributeDefinitions(): Observable<readonly AssetOwnerAttributeDefinition[]>;

  /** The loan-level attributes of one loan. */
  getLoanAttributes(loanId: number): Observable<AssetOwnerLoanAttributes>;

  /**
   * Corrects one loan-level attribute.
   *
   * The platform calls this a correction rather than an update, and it takes a single key and
   * value rather than the whole set, so each edit is its own request.
   */
  updateLoanAttribute(loanId: number, attribute: AssetOwnerAttribute): Observable<void>;
}

export const EXTERNAL_ASSET_OWNER_API = new InjectionToken<ExternalAssetOwnerApi>(
  'EXTERNAL_ASSET_OWNER_API',
  {
    providedIn: 'root',
    factory: () => inject(FineractExternalAssetOwnerApi),
  },
);
