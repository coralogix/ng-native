---
title: Contacts
summary: The address book, a contact your app keeps current, and the system's contact screens.
---

# Contacts

`Contacts` reads and writes the people in the device's address book, the ones the system Contacts
app shows, bound to `expo-contacts`. It also shows the system's own screens: the contact picker, the
form for a new contact, and on iOS 18 and later the picker for sharing more contacts with an app
that has limited access.

The service uses the module's object API. A `Contact` is a handle whose details are read and written
with its own async methods: `getDetails()`, `getPhones()`, `addPhone()`, `update()`, `patch()`,
`editWithForm()`, `delete()` and the rest. On iOS a `Group` and a `Container` are handles too. The
service is where the handles come from, and it holds the permission.

## Install

```sh
npx expo install expo-contacts
```

```ts
import { Contacts, ContactField, ContactsSortOrder } from '@ng-native/expo/contacts';
```

The text in iOS's permission dialog comes from the module's config plugin option,
`contactsPermission`, in `app.json`:

```json
{
  "expo": {
    "plugins": [
      ["expo-contacts", { "contactsPermission": "Allow $(PRODUCT_NAME) to add contacts." }]
    ]
  }
}
```

The plugin also adds Android's `READ_CONTACTS` and `WRITE_CONTACTS` permissions.

On iOS, `expo-contacts` 58.0.10 and later need `expo-modules-core` 58.0.28 or later where the app
uses Expo's precompiled modules: with an older one, the app ends at launch with a missing
`ExpoModulesCore` symbol. Update `expo-modules-core`, or install `expo-contacts` 58.0.9.

## The smallest useful example

```ts
import { Component, inject, signal } from '@angular/core';
import { Text, View } from '@ng-native/components';
import { ContactField, Contacts } from '@ng-native/expo/contacts';

@Component({
  selector: 'app-people',
  imports: [Text, View],
  template: `
    <view>
      @for (person of people(); track person.id) {
        <text>{{ person.fullName }}</text>
      }
    </view>
  `,
})
export class People {
  private readonly contacts = inject(Contacts);
  protected readonly people = signal<{ id: string; fullName: string | null }[]>([]);

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    if (!(await this.contacts.permission.ensure())) return;
    this.people.set(await this.contacts.details([ContactField.FULL_NAME], { limit: 50 }));
  }
}
```

`details()` reads each contact once and answers with the fields asked for, which is faster for a
list than reading each handle's details one by one.

## Reading the address book

`contacts(query?)` answers handles and `details(fields, query?)` answers plain records. Both take
the module's query: `name` to filter by, `sortOrder`, `limit` and `offset`.

```ts
import { inject } from '@angular/core';
import { ContactField, Contacts, ContactsSortOrder } from '@ng-native/expo/contacts';

const contacts = inject(Contacts);

if (await contacts.permission.ensure()) {
  const adas = await contacts.contacts({ name: 'Ada', sortOrder: ContactsSortOrder.GivenName });
  const phones = await adas[0]?.getPhones();
  const total = await contacts.count();
}
```

`contact(id)` answers the handle for an id kept from an earlier call, or `null` if that contact is
no longer in the address book or the app cannot read contacts.

## Keeping a contact your app owns

An app can add one contact of its own and keep it current, such as a card with the numbers its
alerts come from, so the phone shows a name rather than a number. `save(record, saved?)` does that
in one call:

```ts
import { inject } from '@angular/core';
import { Contacts } from '@ng-native/expo/contacts';
import { Storage } from '@ng-native/expo/async-storage';

const contacts = inject(Contacts);
const cardId = inject(Storage).signal<string | null>('contact-card-id', null);

async function saveCard(numbers: readonly string[]): Promise<void> {
  const card = await contacts.save(
    {
      company: 'Acme Paging',
      phones: numbers.map((number) => ({ label: 'pager', number })),
    },
    { id: cardId() },
  );
  if (card) cardId.set(card.id);
}
```

`save()` asks for access first, and resolves to `null` if it is refused. With access it:

1. replaces the contact `id` names, if it is still in the address book;
2. otherwise creates a new one.

Replacing clears what `record` leaves out, so the contact matches what the app last saved. On iOS
it never writes the note, the birthday or the non-Gregorian birthday of a contact it replaces: they
stay as they were, even when `record` has them. Since it replaces
everything, pass only an id `save()` answered: never the id of a contact the user picked. It never
looks a contact up by its name, so it cannot overwrite one of the user's own that happens to share
it.

Keep the id `save()` answers and pass it next time. Saves run one at a time, and a save started
while another with the same id, or none, is still running keeps the contact that one answers, so a
double tap never creates two. A contact the user
deleted is created again on the next `save()`, and so is one Android gave a new id when it merged or
synced it, so call it when the user asks for the card, or when what it holds changes, rather than on
every launch.

To change only some fields of a contact, use the handle's own `patch()`, which leaves the rest:

```ts
const card = await contacts.contact(cardId() ?? '');
await card?.patch({ jobTitle: 'On call' });
```

`create(record)` adds a contact without looking for one first, and also asks for access.

## The system's screens

These show without permission, so an app that only adds or picks a contact never has to ask for the
whole address book:

- `presentCreateForm(record?, options?)` - the system's form for a new contact, filled in with
  `record`, for the user to finish and save. Resolves to `true` if they saved it.
- `pick()` - the system's contact picker. Resolves to the contact chosen, or `null`. The handle's
  id is the app's to keep, but reading its details goes through the permission like any other.

A contact handle's own `editWithForm(options?)` shows the system's form for an existing contact. It
needs the permission, since it reads the contact to fill the form in.

```ts
const added = await contacts.presentCreateForm({
  company: 'Acme Paging',
  phones: [{ label: 'pager', number: '+15550100' }],
});
```

On iOS, `options` sets the form's cancel button with `cancelButtonTitle` and `showsCancelButton`,
and `preventAnimation`.

## Limited access

On iOS 18 and later the user can share some contacts with an app rather than all of them. The
permission is granted either way; `access()` says which:

```ts
const access = await contacts.access(); // 'all', 'limited' or 'none'
```

With limited access, the queries answer only the shared contacts, and two things let the user share
more:

- `presentAccessPicker()` shows the system's picker for choosing more, and resolves to the contacts
  added.
- `<contact-access-button>` is Apple's button that searches the contacts not shared yet for a query,
  typically what the user typed, and shares a match in one tap. Register the element, and show it
  only where `accessButtonAvailable()` is true and `access()` is `'limited'`: Apple hides it when
  the app has every contact.

```ts
import { Component, inject, input, signal } from '@angular/core';
import { registerExpoViews } from '@ng-native/expo';
import { ContactAccessButton, Contacts } from '@ng-native/expo/contacts';

registerExpoViews('contact-access-button');

@Component({
  selector: 'app-invite-search',
  imports: [ContactAccessButton],
  template: `
    @if (contacts.accessButtonAvailable() && limited()) {
      <contact-access-button class="h-12 w-full" [query]="query()" caption="phone" />
    }
  `,
})
export class InviteSearch {
  protected readonly contacts = inject(Contacts);
  readonly query = input('');
  protected readonly limited = signal(false);

  constructor() {
    void this.contacts.access().then((access) => this.limited.set(access === 'limited'));
  }
}
```

The button takes `query`, `caption` (`'default'`, `'email'` or `'phone'`), `ignoredEmails`,
`ignoredPhoneNumbers`, `tintColor` and `textColor`. It needs a width and a height to show. Below
iOS 18 it renders nothing, and on Android it is a plain view.

## Watching for changes

`watch()` answers a signal holding a revision of the address book: `0` when it was first called, and
one more each time a contact is added, edited or deleted, by the app or by anything else. Read it in
an `effect()` or a `computed()` to load again; the number itself means nothing more. Listening
reads the address book, so it starts only when `watch()` is first called, which belongs after access
is granted. The listener is removed when the app is destroyed.

## What it does

- **`permission`** - a [`Permission`](/packages/expo/permissions) for reading and writing the
  address book.
- **`access()`** - `'all'`, `'limited'` or `'none'`, without asking.
- **`contacts(query?)`** and **`details(fields, query?)`** - the contacts a query finds, as handles
  or as records with the fields asked for. Every contact without a query.
- **`count()`** and **`hasAny()`** - how many contacts the app can read, and whether there are any.
- **`contact(id)`** - the handle for an id, or `null` if the contact is gone or cannot be read.
- **`create(record)`** and **`save(record, saved?)`** - a new contact, or the one contact the app
  keeps, after asking for access.
- **`presentCreateForm(record?, options?)`** and **`pick()`** - the system's form and picker.
- **`presentAccessPicker()`** - on iOS 18 and later, the picker for sharing more contacts.
- **`groups(containerId?)`**, **`createGroup(name, containerId?)`**, **`containers()`** and
  **`defaultContainer()`** - on iOS, the groups and the accounts contacts are kept in.
- **`watch()`** - a signal of the address book's revision, which changes when the address book does.
- **`accessButtonAvailable`** - a signal: whether `<contact-access-button>` can show.

`ContactField` and `ContactsSortOrder` are exported beside the service: the module's own enums,
typed as those enums, without loading the module, so code that queries can run in a test.
The module's types are re-exported too: `Contact`, `Group`, `Container`, `CreateContactRecord`,
`ContactPatch`, `ContactQueryOptions`, `CreateFormOptions` and `PartialContactDetails`.

## On iOS

Groups and containers are iOS's alone: iCloud, Exchange and the device each keep their own contacts,
and a group belongs to one of them.

A contact's `note` needs the `com.apple.developer.contacts.notes` entitlement, which Apple grants on
request, and `ios.accessesContactNotes` set to `true` in the app config. Without it, reading leaves
the note out, and a handle's `getNote()` and `setNote()` reject.

## On Android

Android reports a change to `watch()` some seconds late, and can report one change twice. It has no
groups or containers here: `groups()` and `containers()` resolve to empty lists, and `createGroup()`
and `defaultContainer()` to `null`. `presentAccessPicker()` resolves to an empty list, and
`accessButtonAvailable()` is false.

`presentCreateForm()` can resolve to `false` on Android even when the user saved the contact: Google
Contacts reports its form as cancelled either way. To know whether a contact was added, query for
it, or read `watch()`.

## Without the module

On iOS and Android, a missing `expo-contacts` throws a
[`MissingModuleError`](/packages/expo/using-a-module#what-happens-without-the-module-installed) on
the first call or read that needs it. Injecting the service does not throw.

On macOS, Linux, the web, and in a test that provides no fake, the permission is refused, `access()`
resolves to `'none'`, the lists resolve to empty, `count()` to `0`, `hasAny()` and
`presentCreateForm()` to `false`, `contact()`, `create()`, `save()` and `pick()` to `null`, and
`watch()` stays at `0`.

## In a test

Provide `Contacts.SOURCE` with fakes of the module's functions and classes the code under test
calls, and `Contacts.PLATFORM` to be on iOS or Android:

```ts
class FakeContact {
  constructor(readonly id: string) {}
  static async create() {
    return new FakeContact('created');
  }
  async update() {}
}

const cards = injectService(Cards, {
  providers: [
    {
      provide: Contacts.SOURCE,
      useValue: {
        getPermissionsAsync: async () => ({ status: 'granted', granted: true, canAskAgain: true }),
        requestPermissionsAsync: async () => ({
          status: 'granted',
          granted: true,
          canAskAgain: true,
        }),
        Contact: FakeContact,
      },
    },
    { provide: Contacts.PLATFORM, useValue: 'ios' },
  ],
});
```

## Reference

<!-- api: Contacts -->

## Compatibility

<!-- platforms: Contacts -->
