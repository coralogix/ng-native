/**
 * `Contacts`, over a fake of `expo-contacts` that records every call.
 *
 * The module's API is its classes - `Contact`, and on iOS `Group` and `Container` - so the fake is
 * those classes, each recording what reached it. Creating and saving ask for access first, a
 * contact that is gone reads as null, and the change listener waits to be asked for, since
 * starting it reads the address book.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Injector, runInInjectionContext } from '@angular/core';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import {
  ContactField,
  Contacts,
  ContactsSortOrder,
  type NativeContacts,
} from '@ng-native/expo/contacts';
import { servicesWith } from './injected.ts';

interface Options {
  granted?: boolean;
  accessPrivileges?: 'all' | 'limited' | 'none';
  /** The ids in the address book; any other is gone. */
  ids?: readonly string[];
  /** Full names `getAllDetails` answers for a name query, by id. */
  names?: Readonly<Record<string, string>>;
  /** Whether the access picker rejects as it does before iOS 18. */
  oldIos?: boolean;
  /** The name the native module registers `hasAny` under: iOS's, or none at all. */
  hasAny?: 'hasAny' | 'hasAnyContacts' | null;
}

function platform(options: Options = {}) {
  const { granted = true, accessPrivileges, ids = ['c1'], names = {}, oldIos = false } = options;
  const hasAnyName = options.hasAny === undefined ? 'hasAny' : options.hasAny;
  const calls: unknown[][] = [];
  let changed: (() => void) | undefined;
  const answer = {
    status: granted ? 'granted' : 'denied',
    granted,
    canAskAgain: true,
    expires: 'never',
    ...(accessPrivileges && { accessPrivileges }),
  };
  const coded = (code: string) => Object.assign(new Error(code), { code });

  class Contact {
    readonly id: string;
    constructor(id: string) {
      this.id = id;
    }
    async getDetails(fields: unknown) {
      calls.push(['getDetails', this.id, fields]);
      if (!ids.includes(this.id)) throw coded('ERR_CONTACT_NOT_FOUND');
      return { fullName: names[this.id] ?? 'Someone' };
    }
    async update(record: unknown) {
      calls.push(['update', this.id, record]);
      if (!ids.includes(this.id)) throw coded('ERR_RAW_CONTACT_ID_NOT_FOUND');
    }
    static async getAll(...args: unknown[]) {
      calls.push(['Contact.getAll', ...args]);
      return ids.map((id) => new Contact(id));
    }
    static async getAllDetails(fields: unknown, query?: { name?: string }) {
      calls.push(['Contact.getAllDetails', fields, query]);
      return Object.entries(names)
        .filter(([, name]) => !query?.name || name.includes(query.name))
        .map(([id, fullName]) => ({ id, fullName }));
    }
    static async getCount() {
      calls.push(['Contact.getCount']);
      return ids.length;
    }
    static async create(record: unknown) {
      calls.push(['Contact.create', record]);
      return new Contact('created');
    }
    static async presentCreateForm(...args: unknown[]) {
      calls.push(['Contact.presentCreateForm', ...args]);
      return true;
    }
    static async presentPicker() {
      calls.push(['Contact.presentPicker']);
      return new Contact('picked');
    }
    static async presentAccessPicker() {
      calls.push(['Contact.presentAccessPicker']);
      if (oldIos) throw coded('ERR_ACCESS_PICKER_UNAVAILABLE');
      return [new Contact('shared')];
    }
  }
  class Group {
    readonly id: string;
    constructor(id: string) {
      this.id = id;
    }
    static async getAll(...args: unknown[]) {
      calls.push(['Group.getAll', ...args]);
      return [new Group('g1')];
    }
    static async create(...args: unknown[]) {
      calls.push(['Group.create', ...args]);
      return new Group('new-group');
    }
  }
  class Container {
    readonly id: string;
    constructor(id: string) {
      this.id = id;
    }
    static async getAll() {
      calls.push(['Container.getAll']);
      return [new Container('icloud')];
    }
    static async getDefault() {
      calls.push(['Container.getDefault']);
      return new Container('icloud');
    }
  }
  if (hasAnyName) {
    Object.assign(Contact, {
      [hasAnyName]: async () => (calls.push([`Contact.${hasAnyName}`]), ids.length > 0),
    });
  }
  const native = {
    getPermissionsAsync: async () => (calls.push(['getPermissionsAsync']), answer),
    requestPermissionsAsync: async () => (calls.push(['requestPermissionsAsync']), answer),
    addContactsChangeListener: (listener: () => void) => {
      calls.push(['addContactsChangeListener']);
      changed = listener;
      return { remove: () => void calls.push(['remove']) };
    },
    Contact,
    Group,
    Container,
  } as unknown as NativeContacts;
  return Object.assign(native, {
    calls,
    change: () => changed?.(),
    called: (name: string) => calls.filter(([one]) => one === name),
  });
}

const serviceOn = (native: NativeContacts | null, on: 'ios' | 'android' | null = 'ios') =>
  servicesWith(
    [
      [Contacts.SOURCE, native],
      [Contacts.PLATFORM, on],
      [Contacts.ACCESS_BUTTON, false],
    ],
    () => new Contacts(),
  );

describe('contacts', () => {
  it('checks and asks for access through the module s own pair', async () => {
    const native = platform();
    const contacts = serviceOn(native);
    assert.equal(await contacts.permission.check(), true);
    assert.equal(await contacts.permission.request(), true);
    assert.deepEqual(native.calls, [['getPermissionsAsync'], ['requestPermissionsAsync']]);
  });

  it('says how much of the address book it can reach', async () => {
    assert.equal(await serviceOn(platform({ accessPrivileges: 'limited' })).access(), 'limited');
    assert.equal(await serviceOn(platform({ accessPrivileges: 'all' })).access(), 'all');
    assert.equal(await serviceOn(platform()).access(), 'all', 'granted, with no scope reported');
    assert.equal(await serviceOn(platform({ granted: false })).access(), 'none');
  });

  it('reaches the module s queries under their own names, with their arguments', async () => {
    const native = platform({ names: { c1: 'Ada Lovelace' } });
    const contacts = serviceOn(native);
    const query = { name: 'Ada', sortOrder: ContactsSortOrder.GivenName, limit: 5 };
    assert.deepEqual(
      (await contacts.contacts(query)).map((one) => one.id),
      ['c1'],
    );
    assert.deepEqual(await contacts.details([ContactField.FULL_NAME], query), [
      { id: 'c1', fullName: 'Ada Lovelace' },
    ]);
    assert.equal(await contacts.count(), 1);
    assert.equal(await contacts.hasAny(), true);
    assert.deepEqual(native.called('Contact.getAll'), [['Contact.getAll', query]]);
    assert.deepEqual(native.called('Contact.getAllDetails'), [
      ['Contact.getAllDetails', ['fullName'], query],
    ]);
  });

  it('asks whether there are any contacts under the name each platform registers', async () => {
    const ios = platform({ hasAny: 'hasAnyContacts' });
    assert.equal(await serviceOn(ios).hasAny(), true);
    assert.deepEqual(ios.called('Contact.hasAnyContacts'), [['Contact.hasAnyContacts']]);
    const neither = platform({ hasAny: null, ids: [] });
    assert.equal(await serviceOn(neither).hasAny(), false);
    assert.deepEqual(neither.called('Contact.getCount'), [['Contact.getCount']]);
  });

  it('answers a contact by its id, and null for one that is gone', async () => {
    const native = platform({ ids: ['c1'] });
    const contacts = serviceOn(native);
    assert.equal((await contacts.contact('c1'))?.id, 'c1');
    assert.equal(await contacts.contact('deleted'), null);
  });

  it('answers no contact without access, and never reads one, on either platform', async () => {
    const native = platform({ granted: false });
    assert.equal(await serviceOn(native, 'android').contact('c1'), null);
    assert.deepEqual(native.called('getDetails'), []);
    assert.deepEqual(native.called('requestPermissionsAsync'), [], 'and does not ask');
  });

  it('passes on an error that is not a missing contact', async () => {
    const native = platform();
    const failing = Object.assign(new Error('no access'), { code: 'ERR_MISSING_PERMISSION' });
    native.Contact.prototype.getDetails = async () => {
      throw failing;
    };
    await assert.rejects(serviceOn(native).contact('c1'), failing);
  });

  it('creates a contact after asking for access', async () => {
    const native = platform();
    const record = { givenName: 'Ada', phones: [{ label: 'mobile', number: '+15550100' }] };
    assert.equal((await serviceOn(native).create(record))?.id, 'created');
    assert.deepEqual(native.called('getPermissionsAsync'), [['getPermissionsAsync']]);
    assert.deepEqual(native.called('Contact.create'), [['Contact.create', record]]);
  });

  it('creates nothing when access is refused', async () => {
    const native = platform({ granted: false });
    assert.equal(await serviceOn(native).create({ givenName: 'Ada' }), null);
    assert.equal(await serviceOn(native).save({ givenName: 'Ada' }, { id: 'c1' }), null);
    assert.deepEqual(native.called('Contact.create'), []);
    assert.deepEqual(native.called('update'), []);
  });

  describe('saving the one contact an app keeps', () => {
    const card = { company: 'Acme Paging', phones: [{ label: 'pager', number: '+15550100' }] };

    it('replaces the contact its id names', async () => {
      const native = platform({ ids: ['card'] });
      const saved = await serviceOn(native).save(card, { id: 'card' });
      assert.equal(saved?.id, 'card');
      assert.deepEqual(native.called('update'), [['update', 'card', card]]);
      assert.deepEqual(native.called('Contact.create'), []);
    });

    it('creates it when its id is gone, and never adopts a contact of the user s', async () => {
      const native = platform({ ids: ['users'], names: { users: 'Acme Paging' } });
      const saved = await serviceOn(native).save(card, { id: 'deleted' });
      assert.equal(saved?.id, 'created');
      assert.deepEqual(native.called('Contact.create'), [['Contact.create', card]]);
      assert.deepEqual(native.called('Contact.getAllDetails'), []);
      assert.deepEqual(native.called('update'), []);
    });

    it('creates it the first time, with no id to look for', async () => {
      const native = platform();
      assert.equal((await serviceOn(native).save(card))?.id, 'created');
      assert.deepEqual(native.called('getDetails'), []);
    });

    for (const code of ['ERR_RAW_CONTACT_ID_NOT_FOUND', 'ERR_FAILED_TO_GET_MUTABLE_CONTACT']) {
      it(`creates it when it goes between being found and being replaced (${code})`, async () => {
        const native = platform({ ids: ['card'] });
        native.Contact.prototype.update = async function () {
          throw Object.assign(new Error('gone'), { code });
        };
        assert.equal((await serviceOn(native).save(card, { id: 'card' }))?.id, 'created');
      });
    }

    it('saves one at a time, so one save never reads the address book mid-write', async () => {
      const native = platform({ ids: ['card'] });
      const contacts = serviceOn(native);
      await Promise.all([contacts.save(card), contacts.save(card, { id: 'card' })]);
      assert.deepEqual(
        native.calls.map(([name]) => name),
        ['getPermissionsAsync', 'Contact.create', 'getPermissionsAsync', 'getDetails', 'update'],
      );
    });

    for (const id of [undefined, 'deleted']) {
      it(`keeps one contact for two saves started together with the id ${id}`, async () => {
        const native = platform({ ids: ['created'] });
        const contacts = serviceOn(native);
        const saves = await Promise.all([contacts.save(card, { id }), contacts.save(card, { id })]);
        assert.deepEqual(
          saves.map((saved) => saved?.id),
          ['created', 'created'],
        );
        assert.deepEqual(native.called('Contact.create'), [['Contact.create', card]]);
        assert.deepEqual(native.called('update'), [['update', 'created', card]]);
      });
    }

    it('creates again for a save started after the last one answered, with no id', async () => {
      const native = platform({ ids: ['created'] });
      const contacts = serviceOn(native);
      await contacts.save(card);
      await contacts.save(card);
      assert.equal(native.called('Contact.create').length, 2);
    });

    it('runs the next save after one that fails', async () => {
      const native = platform({ ids: ['card'] });
      const failing = Object.assign(new Error('disk'), { code: 'ERR_UNKNOWN' });
      native.Contact.prototype.update = async () => {
        throw failing;
      };
      const contacts = serviceOn(native);
      const failed = contacts.save(card, { id: 'card' });
      const next = contacts.save(card);
      await assert.rejects(failed, failing);
      assert.equal((await next)?.id, 'created');
    });
  });

  it('shows the system s forms and picker, which need no permission', async () => {
    const native = platform({ granted: false });
    const contacts = serviceOn(native);
    const record = { givenName: 'Ada' };
    const options = { cancelButtonTitle: 'Not now' };
    assert.equal(await contacts.presentCreateForm(record, options), true);
    assert.equal((await contacts.pick())?.id, 'picked');
    assert.deepEqual(native.called('Contact.presentCreateForm'), [
      ['Contact.presentCreateForm', record, options],
    ]);
    assert.deepEqual(native.called('getPermissionsAsync'), []);
    assert.deepEqual(native.called('requestPermissionsAsync'), []);
  });

  it('gives the create form an empty record when none is given, as iOS requires one', async () => {
    const native = platform();
    await serviceOn(native).presentCreateForm(undefined, { cancelButtonTitle: 'Not now' });
    assert.deepEqual(native.called('Contact.presentCreateForm'), [
      ['Contact.presentCreateForm', {}, { cancelButtonTitle: 'Not now' }],
    ]);
  });

  it('shows the access picker on iOS 18, and answers nothing before it or off iOS', async () => {
    const ios = platform();
    assert.deepEqual(
      (await serviceOn(ios).presentAccessPicker()).map((one) => one.id),
      ['shared'],
    );
    assert.deepEqual(await serviceOn(platform({ oldIos: true })).presentAccessPicker(), []);
    const android = platform();
    assert.deepEqual(await serviceOn(android, 'android').presentAccessPicker(), []);
    assert.deepEqual(android.called('Contact.presentAccessPicker'), []);
  });

  it('reaches groups and containers on iOS', async () => {
    const native = platform();
    const contacts = serviceOn(native);
    assert.deepEqual(
      (await contacts.groups('icloud')).map((one) => one.id),
      ['g1'],
    );
    assert.equal((await contacts.createGroup('On call', 'icloud'))?.id, 'new-group');
    assert.deepEqual(
      (await contacts.containers()).map((one) => one.id),
      ['icloud'],
    );
    assert.equal((await contacts.defaultContainer())?.id, 'icloud');
    assert.deepEqual(native.called('Group.getAll'), [['Group.getAll', 'icloud']]);
    assert.deepEqual(native.called('Group.create'), [['Group.create', 'On call', 'icloud']]);
  });

  it('has no groups or containers on Android, and never calls the module s stand-ins', async () => {
    const native = platform();
    const contacts = serviceOn(native, 'android');
    assert.deepEqual(await contacts.groups(), []);
    assert.equal(await contacts.createGroup('On call'), null);
    assert.deepEqual(await contacts.containers(), []);
    assert.equal(await contacts.defaultContainer(), null);
    assert.deepEqual(native.calls, []);
  });

  it('counts changes only once asked, and listens once however often it is asked', () => {
    const native = platform();
    const contacts = serviceOn(native);
    assert.deepEqual(native.called('addContactsChangeListener'), [], 'listening reads contacts');
    const changes = contacts.watch();
    assert.equal(contacts.watch(), changes);
    assert.equal(changes(), 0);
    native.change();
    native.change();
    assert.equal(changes(), 2);
    assert.deepEqual(native.called('addContactsChangeListener'), [['addContactsChangeListener']]);
  });

  it('listens again on the next call when the module fails to start listening', () => {
    const native = platform();
    const listen = native.addContactsChangeListener;
    let attempts = 0;
    native.addContactsChangeListener = (listener) => {
      if (++attempts === 1) throw new Error('not yet');
      return listen(listener);
    };
    const contacts = serviceOn(native);
    assert.throws(() => contacts.watch(), /not yet/);
    const changes = contacts.watch();
    native.change();
    assert.equal(changes(), 1);
  });

  it('stops listening when the app is destroyed', () => {
    const native = platform();
    const injector = Injector.create({
      providers: [
        { provide: Contacts.SOURCE, useValue: native },
        { provide: Contacts.PLATFORM, useValue: 'ios' },
        { provide: Contacts.ACCESS_BUTTON, useValue: false },
      ],
    });
    runInInjectionContext(injector, () => new Contacts()).watch();
    injector.destroy();
    assert.deepEqual(native.called('remove'), [['remove']]);
  });

  it('has the access button only where the module says it can show', () => {
    const shown = servicesWith(
      [
        [Contacts.SOURCE, platform()],
        [Contacts.PLATFORM, 'ios'],
        [Contacts.ACCESS_BUTTON, true],
      ],
      () => new Contacts(),
    );
    assert.equal(shown.accessButtonAvailable(), true);
    assert.equal(serviceOn(platform()).accessButtonAvailable(), false);
  });

  it('is inert rather than broken with no module installed', async () => {
    const contacts = serviceOn(null);
    assert.equal(contacts.available(), false);
    assert.equal(await contacts.permission.ensure(), false);
    assert.equal(await contacts.access(), 'none');
    assert.deepEqual(await contacts.contacts(), []);
    assert.deepEqual(await contacts.details([ContactField.PHONES]), []);
    assert.equal(await contacts.count(), 0);
    assert.equal(await contacts.hasAny(), false);
    assert.equal(await contacts.contact('c1'), null);
    assert.equal(await contacts.create({ givenName: 'Ada' }), null);
    assert.equal(await contacts.save({ givenName: 'Ada' }, { id: 'c1' }), null);
    assert.equal(await contacts.presentCreateForm(), false);
    assert.equal(await contacts.pick(), null);
    assert.deepEqual(await contacts.presentAccessPicker(), []);
    assert.deepEqual(await contacts.groups(), []);
    assert.equal(await contacts.createGroup('On call'), null);
    assert.deepEqual(await contacts.containers(), []);
    assert.equal(await contacts.defaultContainer(), null);
    assert.equal(contacts.watch()(), 0);
  });
});

describe('contact fields and sort orders', () => {
  it('are the module s own enums, so a query can be written without loading the module', () => {
    // The enums live in files Node cannot load, so their compiled lines are read as text.
    const require = createRequire(import.meta.url);
    const root = path.dirname(require.resolve('expo-contacts/package.json'));
    const source = readFileSync(path.join(root, 'build/types/Contact.props.js'), 'utf8');
    const read = (name: string) =>
      Object.fromEntries(
        [...source.matchAll(new RegExp(`${name}\\["(\\w+)"\\] = "(\\w+)"`, 'g'))].map(
          ([, key, value]) => [key, value],
        ),
      );
    assert.ok(Object.keys(read('ContactField')).length > 0, 'found the enum');
    assert.deepEqual({ ...ContactField }, read('ContactField'));
    assert.deepEqual({ ...ContactsSortOrder }, read('ContactsSortOrder'));
  });
});
