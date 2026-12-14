/**
 * `Contacts`, bound to `expo-contacts`: the people in the device's address book, and the system's
 * screens for picking, creating and editing one.
 *
 * ```ts
 * import { Contacts, ContactField } from '@ng-native/expo/contacts';
 *
 * private readonly contacts = inject(Contacts);
 *
 * async withPhones(): Promise<{ id: string; fullName: string; phones: unknown[] }[]> {
 *   if (!(await this.contacts.permission.ensure())) return [];
 *   return this.contacts.details([ContactField.FULL_NAME, ContactField.PHONES]);
 * }
 *
 * async keepCard(id: string | null): Promise<string | null> {
 *   const card = await this.contacts.save(
 *     { company: 'Acme Paging', phones: [{ label: 'pager', number: '+15550100' }] },
 *     { id },
 *   );
 *   return card?.id ?? null;
 * }
 * ```
 *
 * The module's API is its classes: a `Contact` is a handle whose details are read and written with
 * its own async methods (`getDetails()`, `getPhones()`, `addPhone()`, `update()`, `patch()`,
 * `editWithForm()` and the rest), and on iOS a `Group` and a `Container` are handles too. The
 * service is where they are reached from, so a test can provide them, and where the permission is.
 *
 * Changes to the address book are a signal, but only once `watch()` is called: listening reads the
 * address book, which is not something to do before the user has granted access.
 *
 * Without the module installed, every list answers empty, every lookup null, creating answers
 * null, the system screens answer as cancelled, and the permission is refused.
 */
import { DestroyRef, InjectionToken, Service, inject, signal, type Signal } from '@angular/core';
import type {
  Contact,
  ContactField as ExpoContactField,
  ContactQueryOptions,
  ContactsSortOrder as ExpoContactsSortOrder,
  Container,
  CreateContactRecord,
  CreateFormOptions,
  Group,
  PartialContactDetails,
} from 'expo-contacts';
import { currentPlatform, expoModule, optional, presence, type ModulePlatform } from './native.ts';
import { Permission, UNAVAILABLE } from './permissions.ts';

type Expo = typeof import('expo-contacts');

/** The module's functions and classes this service calls. A test provides fakes of each. */
export type NativeContacts = Pick<
  Expo,
  | 'getPermissionsAsync'
  | 'requestPermissionsAsync'
  | 'addContactsChangeListener'
  | 'Contact'
  | 'Group'
  | 'Container'
>;

/**
 * How much of the address book the app can reach: all of it, only the contacts the user chose
 * (iOS 18 and later), or none.
 */
export type ContactsAccess = 'all' | 'limited' | 'none';

/** Where `save()` looks for the contact it keeps, before it creates a new one. */
export interface SavedContact {
  /** The id `save()` answered last time, if the app kept it. */
  readonly id?: string | null;
}

export type {
  Contact,
  ContactPatch,
  ContactQueryOptions,
  Container,
  CreateContactRecord,
  CreateFormOptions,
  Group,
  PartialContactDetails,
} from 'expo-contacts';

/**
 * The fields of a contact, as `expo-contacts`'s own enum. Importing the enum from the module loads
 * the module, which a test in Node cannot; these are the same strings, typed as the enum.
 */
export const ContactField = {
  IS_FAVOURITE: 'isFavourite',
  FULL_NAME: 'fullName',
  GIVEN_NAME: 'givenName',
  MIDDLE_NAME: 'middleName',
  FAMILY_NAME: 'familyName',
  MAIDEN_NAME: 'maidenName',
  NICKNAME: 'nickname',
  PREFIX: 'prefix',
  SUFFIX: 'suffix',
  PHONETIC_GIVEN_NAME: 'phoneticGivenName',
  PHONETIC_MIDDLE_NAME: 'phoneticMiddleName',
  PHONETIC_FAMILY_NAME: 'phoneticFamilyName',
  COMPANY: 'company',
  PHONETIC_COMPANY_NAME: 'phoneticCompanyName',
  DEPARTMENT: 'department',
  JOB_TITLE: 'jobTitle',
  NOTE: 'note',
  IMAGE: 'image',
  THUMBNAIL: 'thumbnail',
  BIRTHDAY: 'birthday',
  NON_GREGORIAN_BIRTHDAY: 'nonGregorianBirthday',
  EMAILS: 'emails',
  PHONES: 'phones',
  ADDRESSES: 'addresses',
  EXTRA_NAMES: 'extraNames',
  DATES: 'dates',
  RELATIONS: 'relations',
  URL_ADDRESSES: 'urlAddresses',
  SOCIAL_PROFILES: 'socialProfiles',
  IM_ADDRESSES: 'imAddresses',
} as unknown as typeof ExpoContactField;

/** The order a query answers in, as the module's own enum. */
export const ContactsSortOrder = {
  UserDefault: 'userDefault',
  GivenName: 'givenName',
  FamilyName: 'familyName',
  None: 'none',
} as unknown as typeof ExpoContactsSortOrder;

/** What the module rejects with for a contact that is no longer in the address book. */
const GONE = new Set([
  'ERR_CONTACT_NOT_FOUND',
  'ERR_RAW_CONTACT_ID_NOT_FOUND',
  'ERR_FAILED_TO_GET_MUTABLE_CONTACT',
]);

@Service()
export class Contacts {
  /** Overridden in a test to read an address book that is not there. */
  static readonly SOURCE = new InjectionToken<NativeContacts | null>(
    'angular-native.contactsSource',
    { factory: () => expoModule('expo-contacts', () => require('expo-contacts') as Expo) },
  );

  /** Overridden in a test to be on iOS, where groups, containers and the access picker are. */
  static readonly PLATFORM = new InjectionToken<ModulePlatform | null>(
    'angular-native.contactsPlatform',
    { factory: currentPlatform },
  );

  /**
   * Overridden in a test to have Apple's contact access button. Whether the app is on iOS 18 or
   * later with `expo-contacts` installed, as the module itself reports it.
   */
  static readonly ACCESS_BUTTON = new InjectionToken<boolean>(
    'angular-native.contactAccessButton',
    {
      factory: () =>
        currentPlatform() === 'ios' &&
        optional(
          () =>
            (require('expo') as typeof import('expo')).requireOptionalNativeModule<{
              isAvailable?: boolean;
            }>('ExpoContactAccessButton')?.isAvailable,
        ) === true,
    },
  );

  private readonly native = inject(Contacts.SOURCE);
  private readonly platform = inject(Contacts.PLATFORM);

  /**
   * Whether `<contact-access-button>` can show: on iOS 18 and later, with the module installed.
   * Register the element with `registerExpoViews('contact-access-button')`.
   */
  readonly accessButtonAvailable: Signal<boolean> = signal(
    inject(Contacts.ACCESS_BUTTON),
  ).asReadonly();

  /**
   * Whether the module is here. False where the service is absent, on an OS the module is not for,
   * and every call is inert; false too in a build missing the module, where a call can throw a
   * `MissingModuleError`.
   */
  readonly available: Signal<boolean> = presence(this.native);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changed = signal(0);
  private readonly changes = this.changed.asReadonly();
  private watching = false;
  private saving: Promise<unknown> = Promise.resolve();
  /** The save still running or queued last, so a save started beside it keeps the same contact. */
  private lastSave: {
    readonly id: string | null;
    readonly answer: Promise<Contact | null>;
  } | null = null;

  /** Reading and writing the address book. On iOS 18 and later it is granted for limited access too. */
  readonly permission: Permission = Permission.of(
    () => this.native?.getPermissionsAsync() ?? Promise.resolve(UNAVAILABLE),
    () => this.native?.requestPermissionsAsync() ?? Promise.resolve(UNAVAILABLE),
  );

  /**
   * How much of the address book the app can reach, without asking: `'limited'` only on iOS 18 and
   * later, where the user can share some contacts rather than all.
   */
  async access(): Promise<ContactsAccess> {
    if (!this.native) return 'none';
    const answer = await this.native.getPermissionsAsync();
    return answer.accessPrivileges ?? (answer.granted ? 'all' : 'none');
  }

  /**
   * The contacts a query finds, as handles: `name` to filter by, `sortOrder`, `limit` and `offset`.
   * Every contact without one.
   */
  async contacts(options?: ContactQueryOptions): Promise<Contact[]> {
    return (await this.native?.Contact.getAll(options)) ?? [];
  }

  /**
   * The same query, answered with the fields asked for at once rather than as handles: faster for
   * a list, since it reads each contact once. Each answer carries its `id` too.
   */
  async details<const T extends readonly ExpoContactField[]>(
    fields: T,
    options?: ContactQueryOptions,
  ): Promise<PartialContactDetails<T>[]> {
    return (await this.native?.Contact.getAllDetails(fields, options)) ?? [];
  }

  /** How many contacts the app can read. */
  async count(): Promise<number> {
    return (await this.native?.Contact.getCount()) ?? 0;
  }

  /** Whether the app can read any contact at all. */
  async hasAny(): Promise<boolean> {
    if (!this.native) return false;
    // iOS registers the native function as `hasAnyContacts`, Android as `hasAny`.
    const native = this.native.Contact as unknown as Record<string, unknown>;
    const has = (native['hasAny'] ?? native['hasAnyContacts']) as
      (() => Promise<boolean>) | undefined;
    return has ? has.call(native) : (await this.count()) > 0;
  }

  /**
   * The contact with this id, such as one kept from an earlier call. Null if it is gone, or if the
   * app cannot read contacts: iOS answers a contact it cannot read as gone, Android rejects.
   */
  async contact(id: string): Promise<Contact | null> {
    if (!this.native || !(await this.permission.check())) return null;
    const contact = new this.native.Contact(id);
    try {
      await contact.getDetails([ContactField.FULL_NAME]);
    } catch (error) {
      if (gone(error)) return null;
      throw error;
    }
    return contact;
  }

  /** A new contact, with the module's own record. Asks for access first; null if it is refused. */
  async create(record: CreateContactRecord): Promise<Contact | null> {
    if (!this.native || !(await this.permission.ensure())) return null;
    return this.native.Contact.create(record);
  }

  /**
   * Keeps one contact the app owns, such as a card with its support numbers: the contact `id`
   * names, replaced with `record`, or else a new one. Replacing clears what `record` leaves out,
   * so pass only the id of a contact the app created. On iOS it never writes the note, the
   * birthday or the non-Gregorian birthday of a contact it replaces: they stay as they were.
   * Asks for access first; null if it is refused.
   *
   * Keep the id it answers with, and pass it next time: a contact the user deleted is created
   * again. Saves run one at a time, and one started with the same id, or none, while another is
   * still running keeps the contact that one answers, so a double tap never creates two.
   */
  save(record: CreateContactRecord, { id = null }: SavedContact = {}): Promise<Contact | null> {
    const previous = this.lastSave?.id === id ? this.lastSave.answer : null;
    const answer = this.saving.then(async () => {
      try {
        const kept = previous && (await previous.catch(() => null));
        return await this.saveNow(record, { id: kept?.id ?? id });
      } finally {
        // Before the caller hears back, so a save it starts next is not taken for one beside it.
        if (this.lastSave === last) this.lastSave = null;
      }
    });
    const last = (this.lastSave = { id, answer });
    this.saving = answer.catch(() => undefined);
    return answer;
  }

  /**
   * The system's form for a new contact, filled in with `record` if one is given, for the user to
   * finish and save. Needs no permission. True if the user saved it; on Android, Google Contacts
   * reports a saved form as cancelled too, so false does not mean nothing was added.
   */
  async presentCreateForm(
    record: CreateContactRecord = {},
    options?: CreateFormOptions,
  ): Promise<boolean> {
    return (await this.native?.Contact.presentCreateForm(record, options)) ?? false;
  }

  /**
   * The system's contact picker. Needs no permission to show, but reading the handle it answers
   * does. Null if the user cancels it.
   */
  async pick(): Promise<Contact | null> {
    return (await this.native?.Contact.presentPicker()) ?? null;
  }

  /**
   * On iOS 18 and later, after the user has granted access to only some contacts, shows the
   * system picker for sharing more. Answers the contacts they added, and nothing elsewhere.
   */
  async presentAccessPicker(): Promise<Contact[]> {
    if (!this.native || this.platform !== 'ios') return [];
    try {
      return await this.native.Contact.presentAccessPicker();
    } catch (error) {
      if (code(error) === 'ERR_ACCESS_PICKER_UNAVAILABLE') return [];
      throw error;
    }
  }

  /** On iOS, the groups in a container, or in every container without one. Nothing on Android. */
  async groups(containerId?: string): Promise<Group[]> {
    return this.ios() ? this.native!.Group.getAll(containerId) : [];
  }

  /** On iOS, a new group, in the default container unless one is given. Null on Android. */
  async createGroup(name: string, containerId?: string): Promise<Group | null> {
    return this.ios() ? this.native!.Group.create(name, containerId) : null;
  }

  /** On iOS, the accounts contacts are kept in: the device, iCloud, Exchange. Nothing on Android. */
  async containers(): Promise<Container[]> {
    return this.ios() ? this.native!.Container.getAll() : [];
  }

  /** On iOS, the container new contacts go in. Null on Android. */
  async defaultContainer(): Promise<Container | null> {
    return this.ios() ? this.native!.Container.getDefault() : null;
  }

  /**
   * A revision of the address book, counting up from 0 each time it changes after the first call:
   * a contact added, edited or deleted, by the app or anything else. Call it once access is granted, since listening reads the
   * address book. Android reports a change some seconds late, and can report one change twice. The
   * listener is removed when the app is destroyed.
   */
  watch(): Signal<number> {
    if (this.native && !this.watching) {
      const subscription = this.native.addContactsChangeListener(() =>
        this.changed.update((count) => count + 1),
      );
      this.watching = true;
      this.destroyRef.onDestroy(() => subscription.remove());
    }
    return this.changes;
  }

  private async saveNow(
    record: CreateContactRecord,
    { id }: SavedContact,
  ): Promise<Contact | null> {
    if (!this.native || !(await this.permission.ensure())) return null;
    const existing = id ? await this.contact(id) : null;
    if (!existing) return this.native.Contact.create(record);
    try {
      await existing.update(record);
      return existing;
    } catch (error) {
      if (gone(error)) return this.native.Contact.create(record);
      throw error;
    }
  }

  /** Groups and containers are Contacts framework's, and the module has them only on iOS. */
  private ios(): boolean {
    return this.native !== null && this.platform === 'ios';
  }
}

export { ContactAccessButton, type ContactAccessCaption } from './contact-access-button.ts';

function gone(error: unknown): boolean {
  return GONE.has(code(error) as string);
}

function code(error: unknown): unknown {
  return (error as { code?: unknown } | null)?.code;
}
