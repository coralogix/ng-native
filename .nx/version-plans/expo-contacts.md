---
__default__: patch
---

`Contacts` on `@ng-native/expo/contacts` reads and writes the address book on iOS and Android, bound to `expo-contacts`, and keeps a contact an app owns up to date with `save()`.

It answers queries of the address book, a contact by its id, and how much access the user granted, `'limited'` on iOS 18 and later. `create()` adds a contact, and `save()` replaces the one an app keeps, found by the id it answered last time, or creates it, one save at a time. It shows the system's contact picker and new-contact form, which need no permission, and keeps a signal of the address book's revision once `watch()` is called. On iOS it also reaches groups and containers, and from iOS 18 the picker for sharing more contacts. It is absent on macOS, Linux and the web.

`<contact-access-button>` is Apple's contact access button on iOS 18 and later, registered with `registerExpoViews('contact-access-button')`, with typed inputs from `ContactAccessButton`. It is a plain view on Android.
