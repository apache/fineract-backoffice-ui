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

import { Injectable, inject } from '@angular/core';
import { map } from 'rxjs/operators';
import type { Observable } from 'rxjs';

import {
  ExternalAssetOwnerLoanProductAttributesService,
  ExternalAssetOwnersService,
} from '../../../api';
import type {
  ExternalAssetOwnerLoanAttributesData,
  ExternalTransferLoanProductAttributesTemplateData,
} from '../../../api';
import type {
  AssetOwnerAttribute,
  AssetOwnerAttributeDefinition,
  AssetOwnerLoanAttributes,
  ExternalAssetOwnerApi,
} from './external-asset-owner.api';

/**
 * {@link ExternalAssetOwnerApi} over the generated OpenAPI client.
 *
 * One of the few places allowed to import `src/app/api` — see ADR 0006 and the `files` override
 * in `eslint.config.js`.
 */
@Injectable({ providedIn: 'root' })
export class FineractExternalAssetOwnerApi implements ExternalAssetOwnerApi {
  private readonly owners = inject(ExternalAssetOwnersService);
  private readonly productAttributes = inject(ExternalAssetOwnerLoanProductAttributesService);

  getAttributeDefinitions(): Observable<readonly AssetOwnerAttributeDefinition[]> {
    return this.productAttributes
      .getExternalAssetOwnersLoanProductTemplate()
      .pipe(map((definitions) => (definitions ?? []).flatMap(toDefinition)));
  }

  getLoanAttributes(loanId: number): Observable<AssetOwnerLoanAttributes> {
    return this.owners
      .getExternalAssetOwnersLoansLoanIdAttributes(loanId)
      .pipe(map((data) => toLoanAttributes(data)));
  }

  updateLoanAttribute(loanId: number, attribute: AssetOwnerAttribute): Observable<void> {
    return this.owners
      .putExternalAssetOwnersLoansLoanIdAttributes(loanId, {
        attributeKey: attribute.attributeKey,
        attributeValue: attribute.attributeValue,
      })
      .pipe(map(() => undefined));
  }
}

function toDefinition(
  data: ExternalTransferLoanProductAttributesTemplateData,
): AssetOwnerAttributeDefinition[] {
  return data.attributeKey
    ? [
        {
          attributeKey: data.attributeKey,
          attributeValues: [...(data.attributeValues ?? [])],
          multiValue: data.multiValue === true,
        },
      ]
    : [];
}

function toLoanAttributes(
  data: ExternalAssetOwnerLoanAttributesData | null,
): AssetOwnerLoanAttributes {
  const d = data ?? {};
  return {
    // A loan with no transfer answers 200 and an empty set rather than a 404, so an empty list
    // is a real answer and not a missing one.
    attributes: (d.attributes ?? []).flatMap((attribute) =>
      attribute.attributeKey
        ? [
            {
              attributeKey: attribute.attributeKey,
              attributeValue: attribute.attributeValue ?? '',
            },
          ]
        : [],
    ),
    hasLoanLevelCopy: d.hasLoanLevelCopy === true,
    copiedFromTransferId: d.copiedFromTransferId ?? null,
    loanExternalId: d.loanExternalId ?? null,
  };
}
