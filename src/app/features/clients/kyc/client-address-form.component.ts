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

import { FormFieldComponent } from '../../../ui/form-field/form-field.component';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../../../core/adapters';
import {
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardContent,
  IonGrid,
  IonRow,
  IonCol,
  IonItem,
  IonInput,
  IonSelect,
  IonSelectOption,
  IonToggle,
  IonButton,
} from '@ionic/angular/standalone';
import {
  ClientsAddressService,
  ClientAddressRequest,
  CodeValueData,
  AddressData,
} from '../../../api';

@Component({
  selector: 'app-client-address-form',
  standalone: true,
  imports: [
    FormsModule,
    FormFieldComponent,
    TranslatePipe,
    IonCard,
    IonCardHeader,
    IonCardTitle,
    IonCardContent,
    IonGrid,
    IonRow,
    IonCol,
    IonItem,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonToggle,
    IonButton,
  ],
  template: `
    <div class="form-container">
      <ion-card>
        <ion-card-header>
          <ion-card-title>
            {{
              isEditMode
                ? ('CLIENTS.EDIT_ADDRESS' | appTranslate)
                : ('CLIENTS.ADD_ADDRESS' | appTranslate)
            }}
          </ion-card-title>
        </ion-card-header>

        <ion-card-content>
          <form #addressForm="ngForm" (ngSubmit)="onSubmit()" class="address-form">
            <ion-grid class="ion-no-padding">
              <ion-row>
                <ion-col size="12" size-md="6">
                  <app-form-field label="CLIENTS.ADDRESS_TYPE" [required]="true">
                    <ion-select
                      interface="popover"
                      name="addressTypeId"
                      [(ngModel)]="address().addressTypeId"
                      required
                      id="address-type-select"
                      data-testid="address-type-select"
                    >
                      @for (type of addressTypes(); track type.id) {
                        <ion-select-option [value]="type.id">{{ type.name }}</ion-select-option>
                      }
                    </ion-select>
                  </app-form-field>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <app-form-field label="CLIENTS.ADDRESS_LINE_1" [required]="true">
                    <ion-input
                      type="text"
                      name="addressLine1"
                      [(ngModel)]="address().addressLine1"
                      required
                      id="address-line1-input"
                      data-testid="address-line1-input"
                    ></ion-input>
                  </app-form-field>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <app-form-field label="CLIENTS.ADDRESS_LINE_2">
                    <ion-input
                      type="text"
                      name="addressLine2"
                      [(ngModel)]="address().addressLine2"
                      id="address-line2-input"
                      data-testid="address-line2-input"
                    ></ion-input>
                  </app-form-field>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <app-form-field label="CLIENTS.ADDRESS_LINE_3">
                    <ion-input
                      type="text"
                      name="addressLine3"
                      [(ngModel)]="address().addressLine3"
                      id="address-line3-input"
                      data-testid="address-line3-input"
                    ></ion-input>
                  </app-form-field>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <app-form-field label="CLIENTS.CITY">
                    <ion-input
                      type="text"
                      name="city"
                      [(ngModel)]="address().city"
                      id="address-city-input"
                      data-testid="address-city-input"
                    ></ion-input>
                  </app-form-field>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <app-form-field label="CLIENTS.TOWN_VILLAGE">
                    <ion-input
                      type="text"
                      name="townVillage"
                      [(ngModel)]="address().townVillage"
                      id="address-town-input"
                      data-testid="address-town-input"
                    ></ion-input>
                  </app-form-field>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <app-form-field label="CLIENTS.COUNTY_DISTRICT">
                    <ion-input
                      type="text"
                      name="countyDistrict"
                      [(ngModel)]="address().countyDistrict"
                      id="address-county-input"
                      data-testid="address-county-input"
                    ></ion-input>
                  </app-form-field>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <app-form-field label="CLIENTS.STATE">
                    <ion-select
                      interface="popover"
                      name="stateProvinceId"
                      [(ngModel)]="address().stateProvinceId"
                      id="address-state-select"
                      data-testid="address-state-select"
                    >
                      @for (state of states(); track state.id) {
                        <ion-select-option [value]="state.id">{{ state.name }}</ion-select-option>
                      }
                    </ion-select>
                  </app-form-field>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <app-form-field label="CLIENTS.COUNTRY">
                    <ion-select
                      interface="popover"
                      name="countryId"
                      [(ngModel)]="address().countryId"
                      id="address-country-select"
                      data-testid="address-country-select"
                    >
                      @for (country of countries(); track country.id) {
                        <ion-select-option [value]="country.id">{{
                          country.name
                        }}</ion-select-option>
                      }
                    </ion-select>
                  </app-form-field>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <app-form-field label="CLIENTS.POSTAL_CODE">
                    <ion-input
                      type="text"
                      name="postalCode"
                      [(ngModel)]="address().postalCode"
                      id="address-postal-input"
                      data-testid="address-postal-input"
                    ></ion-input>
                  </app-form-field>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <app-form-field label="CLIENTS.LATITUDE">
                    <ion-input
                      type="number"
                      name="latitude"
                      [(ngModel)]="address().latitude"
                      id="address-latitude-input"
                      data-testid="address-latitude-input"
                    ></ion-input>
                  </app-form-field>
                </ion-col>

                <ion-col size="12" size-md="6">
                  <app-form-field label="CLIENTS.LONGITUDE">
                    <ion-input
                      type="number"
                      name="longitude"
                      [(ngModel)]="address().longitude"
                      id="address-longitude-input"
                      data-testid="address-longitude-input"
                    ></ion-input>
                  </app-form-field>
                </ion-col>

                <ion-col size="12">
                  <ion-item>
                    <ion-toggle
                      name="isActive"
                      [(ngModel)]="address().isActive"
                      id="address-active-toggle"
                      data-testid="address-active-toggle"
                      >{{ 'COMMON.ACTIVE' | appTranslate }}</ion-toggle
                    >
                  </ion-item>
                </ion-col>
              </ion-row>
            </ion-grid>

            <div class="form-actions">
              <ion-button
                fill="clear"
                color="medium"
                type="button"
                (click)="onCancel()"
                id="address-cancel-btn"
                data-testid="address-cancel-btn"
              >
                {{ 'COMMON.CANCEL' | appTranslate }}
              </ion-button>
              <ion-button
                color="primary"
                type="submit"
                [disabled]="!addressForm.form.valid"
                id="address-submit-btn"
                data-testid="address-submit-btn"
              >
                {{ 'COMMON.SAVE' | appTranslate }}
              </ion-button>
            </div>
          </form>
        </ion-card-content>
      </ion-card>
    </div>
  `,
})
export class ClientAddressFormComponent implements OnInit {
  private readonly addressService = inject(ClientsAddressService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly clientViewPath = '/clients/view';

  clientId!: number;
  addressId?: number;
  isEditMode = false;

  readonly addressTypes = signal<CodeValueData[]>([]);
  readonly states = signal<CodeValueData[]>([]);
  readonly countries = signal<CodeValueData[]>([]);

  readonly address = signal<ClientAddressRequest>({
    addressTypeId: undefined,
    addressLine1: '',
    addressLine2: '',
    addressLine3: '',
    city: '',
    townVillage: '',
    countyDistrict: '',
    stateProvinceId: undefined,
    countryId: undefined,
    postalCode: '',
    latitude: undefined,
    longitude: undefined,
    isActive: true,
  });

  ngOnInit(): void {
    this.clientId = Number(this.route.snapshot.paramMap.get('clientId'));
    this.addressId = Number(this.route.snapshot.paramMap.get('id'));

    this.loadTemplate();

    if (this.addressId) {
      this.isEditMode = true;
      this.loadAddressData();
    }
  }

  loadTemplate(): void {
    this.addressService.getClientAddressesTemplate().subscribe((data: AddressData) => {
      this.addressTypes.set(data.addressTypeIdOptions || []);
      this.states.set(data.stateProvinceIdOptions || []);
      this.countries.set(data.countryIdOptions || []);
    });
  }

  loadAddressData(): void {
    this.addressService.getClientClientidAddresses(this.clientId).subscribe((data) => {
      const addr = data.find((a) => a.addressId === this.addressId);
      if (addr) {
        this.address.set({
          addressId: addr.addressId,
          addressTypeId: addr.addressTypeId,
          addressLine1: addr.addressLine1,
          addressLine2: addr.addressLine2,
          addressLine3: addr.addressLine3,
          city: addr.city,
          townVillage: addr.townVillage,
          countyDistrict: addr.countyDistrict,
          stateProvinceId: addr.stateProvinceId,
          countryId: addr.countryId,
          postalCode: addr.postalCode,
          latitude: addr.latitude,
          longitude: addr.longitude,
          isActive: addr.isActive,
        });
      }
    });
  }

  onSubmit(): void {
    if (this.isEditMode) {
      this.addressService.putClientClientidAddresses(this.clientId, this.address()).subscribe({
        next: () => this.router.navigate([this.clientViewPath, this.clientId]),
        error: (err) => console.error('Failed to update address', err),
      });
    } else {
      // For creation, Fineract uses a 'type' query param in addClientAddress
      this.addressService
        .postClientClientidAddresses(this.clientId, this.address(), this.address().addressTypeId)
        .subscribe({
          next: () => this.router.navigate([this.clientViewPath, this.clientId]),
          error: (err) => console.error('Failed to add address', err),
        });
    }
  }

  onCancel(): void {
    this.router.navigate([this.clientViewPath, this.clientId]);
  }
}
