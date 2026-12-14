/**
 * `<contact-access-button>`: Apple's `ContactAccessButton`, from `expo-contacts`, on iOS 18 and
 * later. Where the user has shared only some contacts, it finds the ones matching `query` among
 * the rest, and one tap shares a match with the app, without the app reading the whole address book.
 *
 * Registered with `registerExpoViews('contact-access-button')`, like the other Expo views. It needs
 * a width and a height to show. Show it only where `Contacts.accessButtonAvailable()` is true; on
 * Android and before iOS 18 it is a plain view.
 *
 * ```html
 * <contact-access-button class="h-12 w-full" [query]="search()" caption="phone" />
 * ```
 */
import { Component, input } from '@angular/core';

/** What the button shows under a single match's name. */
export type ContactAccessCaption = 'default' | 'email' | 'phone';

@Component({
  selector: 'contact-access-button',
  template: '',
  host: {
    '[query]': 'query()',
    '[caption]': 'caption()',
    '[ignoredEmails]': 'ignoredEmails()',
    '[ignoredPhoneNumbers]': 'ignoredPhoneNumbers()',
    '[tintColor]': 'tintColor()',
    '[textColor]': 'textColor()',
  },
})
export class ContactAccessButton {
  /** The text to match contacts the app cannot see yet against, typically what the user typed. */
  readonly query = input<string>();
  /** Under a single match's name: nothing, its email address or its phone number. */
  readonly caption = input<ContactAccessCaption>();
  /** Leaves out matches with any of these email addresses, such as contacts the app already has. */
  readonly ignoredEmails = input<readonly string[]>();
  /** Leaves out matches with any of these phone numbers. */
  readonly ignoredPhoneNumbers = input<readonly string[]>();
  /** The button's tint, and that of the list it shows when more than one contact matches. */
  readonly tintColor = input<string>();
  /** The title's colour; the caption takes a dimmer shade of it. */
  readonly textColor = input<string>();
}
