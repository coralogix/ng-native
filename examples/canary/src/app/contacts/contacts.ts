import { Component, effect, inject, signal } from '@angular/core';
import { Pressable, ScrollView, Text, TextInput, View } from '@ng-native/components';
import {
  ContactAccessButton,
  ContactField,
  Contacts,
  type ContactsAccess,
} from '@ng-native/expo/contacts';
import { Storage } from '@ng-native/expo/async-storage';
import { NativeHeader } from '@ng-native/router';
import { page } from '../screen-styles.ts';

const CARD_NAME = 'Canary Paging';

/** The card's numbers, one more each time it is saved, to show it being kept up to date. */
const numbers = (count: number) =>
  Array.from({ length: count }, (_, index) => `+1555010${index.toString().padStart(2, '0')}`);

/**
 * `@ng-native/expo/contacts` on the device: the address book, a card the app keeps up to date,
 * the system's picker and form, and on iOS 18 the limited-access picker and button.
 */
@Component({
  selector: 'x-contacts',
  imports: [ContactAccessButton, NativeHeader, Pressable, ScrollView, Text, TextInput, View],
  template: `
    <native-header title="Contacts" />
    <scroll-view class="screen">
      <view [style]="page.content">
        <text class="body">{{ status() }}</text>
        <text class="hint">
          Access: {{ contacts.permission.status() }} ({{ access() }}), changes seen:
          {{ changes() }}
        </text>

        <view [style]="page.row">
          <pressable class="button" (press)="load()">
            <text class="button-label">Load contacts</text>
          </pressable>
          <pressable class="button" [disabled]="saving()" (press)="saveCard()">
            <text class="button-label">{{ saving() ? 'Saving...' : 'Save card' }}</text>
          </pressable>
        </view>
        <view [style]="page.row">
          <pressable class="button" (press)="pick()">
            <text class="button-label">Pick</text>
          </pressable>
          <pressable class="button" (press)="createWithForm()">
            <text class="button-label">New with form</text>
          </pressable>
          <pressable class="button" (press)="shareMore()">
            <text class="button-label">Share more</text>
          </pressable>
        </view>

        @if (contacts.accessButtonAvailable() && access() === 'limited') {
          <text-input
            class="field"
            [(value)]="query"
            placeholder="Find a contact not shared yet"
            placeholderTextColor="#6c6c78"
          />
          <contact-access-button class="h-12 w-full" [query]="query()" caption="phone" />
        }

        @for (person of people(); track person.id) {
          <text class="hint">{{ person.fullName }}: {{ person.phones }}</text>
        }
      </view>
    </scroll-view>
  `,
})
export class ContactsPage {
  protected readonly contacts = inject(Contacts);
  protected readonly page = page;
  private readonly cardId = inject(Storage).signal<string | null>('canary-contact-card', null);
  private saves = 0;

  protected readonly status = signal('Load the address book, or save the card');
  protected readonly access = signal<ContactsAccess | 'unknown'>('unknown');
  protected readonly changes = signal(0);
  protected readonly saving = signal(false);
  protected readonly query = signal('');
  protected readonly people = signal<{ id: string; fullName: string; phones: string }[]>([]);

  constructor() {
    effect(() => {
      // Started only once access is granted: listening reads the address book.
      if (this.contacts.permission.granted()) this.changes.set(this.contacts.watch()());
    });
  }

  protected async load(): Promise<void> {
    if (!(await this.contacts.permission.ensure())) {
      this.status.set('Contacts access was refused');
      return;
    }
    this.access.set(await this.contacts.access());
    const found = await this.contacts.details([ContactField.FULL_NAME, ContactField.PHONES], {
      limit: 20,
    });
    this.people.set(
      found.map(({ id, fullName, phones }) => ({
        id,
        fullName: fullName ?? '(no name)',
        phones: (phones ?? []).map((phone) => phone.number).join(', ') || 'no phones',
      })),
    );
    this.status.set(`${await this.contacts.count()} contacts, showing ${found.length}`);
  }

  protected async saveCard(): Promise<void> {
    this.saves += 1;
    this.saving.set(true);
    const card = await this.contacts
      .save(
        {
          company: CARD_NAME,
          phones: numbers(this.saves).map((number) => ({ label: 'pager', number })),
        },
        { id: this.cardId() },
      )
      .finally(() => this.saving.set(false));
    if (!card) {
      this.status.set('Contacts access was refused');
      return;
    }
    const kept = card.id === this.cardId();
    this.cardId.set(card.id);
    this.status.set(`${kept ? 'Updated' : 'Saved'} ${CARD_NAME} with ${this.saves} numbers`);
  }

  protected async pick(): Promise<void> {
    const picked = await this.contacts.pick();
    if (!picked) {
      this.status.set('Nothing picked');
      return;
    }
    // The picker needs no permission, but reading what it answers does.
    const name = (await this.contacts.permission.check()) ? await picked.getFullName() : null;
    this.status.set(`Picked ${name ?? `contact ${picked.id}`}`);
  }

  protected async createWithForm(): Promise<void> {
    const saved = await this.contacts.presentCreateForm({
      givenName: 'Ada',
      familyName: 'Lovelace',
      phones: [{ label: 'mobile', number: '+15550199' }],
    });
    this.status.set(saved ? 'Saved from the form' : 'The form was cancelled');
  }

  protected async shareMore(): Promise<void> {
    const added = await this.contacts.presentAccessPicker();
    this.status.set(`Shared ${added.length} more (iOS 18 and later, with limited access)`);
  }
}
