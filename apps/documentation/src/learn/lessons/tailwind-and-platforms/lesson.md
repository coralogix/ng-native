---
title: Tailwind and platforms
---

Stylesheets work, and for a small app they are plenty. Tailwind is the other way to style one.
`@ng-native/tailwind` takes the CSS Tailwind generates and passes it through the same native CSS
compiler as a component's `styles`, so the two treat a declaration a device cannot draw the same
way: it is dropped with a build warning, and a utility with no native equivalent does nothing on
the device. The preset also adds
what a phone needs and a browser does not: `ios:` and `android:` variants, and safe-area utilities
such as `pt-safe`.

The course sets Tailwind up for you. In an Expo app, a stylesheet imports Tailwind's theme and
utilities and `@ng-native/tailwind/native.css`, but not Tailwind's preflight, which is a browser
reset; `withTailwind` in the Metro config builds it; and the generated stylesheet goes to `mount()`
as `globalStyles`. [Tailwind](/packages/tailwind) covers the setup.

## Swap the screen's stylesheet for classes

**Task:** Delete `styles` from `app.ts`, and put the same design on the elements as classes:

<!-- prompt: In src/app/app.ts of my Angular Native app, which is set up with @ng-native/tailwind, delete the component's styles and put the same design on the elements as Tailwind classes: flex-1 gap-2 bg-zinc-100 px-5 pt-safe on the screen <view>, pt-4 text-3xl font-bold text-zinc-900 on the Today title, text-zinc-500 on the left to do count, and text-zinc-500 on the No habits yet text. -->

```html
<view class="flex-1 gap-2 bg-zinc-100 px-5 pt-safe">
  <text class="pt-4 text-3xl font-bold text-zinc-900">Today</text>
  <text class="text-zinc-500">{{ remaining() }} left to do</text>
  ...
</view>
```

`pt-safe` applies the top safe-area inset, and `pt-4` on the title adds the 16 points the
stylesheet's calculation did. `pt-safe-4` would do both on the screen in one class. Either reads
the safe-area custom properties from the first lesson, so on a device they need a
`<safe-area-provider>` too.

**Try it:** take `pt-safe` off the screen's `<view>`, and watch where the title goes in the
preview. Put it back afterwards.

## Style the habit row with utilities

**Task:** Do the same in `habit-row.ts`.

<!-- prompt: In src/app/habit-row.ts of my Angular Native app, which is set up with @ng-native/tailwind, delete the component's styles and give the pressable class="mt-2 flex-row items-center justify-between rounded-xl bg-white p-4 active:bg-zinc-200", the name text class="text-base text-zinc-900", and the status text [class]="done() ? 'text-emerald-600' : 'text-zinc-500'". -->

`active:` styles the row while a finger is on it:

```html
<pressable
  class="mt-2 flex-row items-center justify-between rounded-xl bg-white p-4 active:bg-zinc-200"
  accessibilityRole="button"
  (press)="toggle.emit()"
>
  <text class="text-base text-zinc-900">{{ name() }}</text>
  <text [class]="done() ? 'text-emerald-600' : 'text-zinc-500'">
    {{ done() ? 'Done' : 'To do' }}
  </text>
</pressable>
```

**Try it:** take `active:bg-zinc-200` off the pressable, and watch the check for a touched row
fail.

## Look at home on each platform

**Task:** Give the title and the count `android:` and `ios:` classes, and the row squarer corners
on Android.

<!-- prompt: In my Angular Native app, which is set up with @ng-native/tailwind, add android:text-2xl android:font-medium to the Today title and ios:text-xs ios:font-semibold ios:uppercase to the left to do count in src/app/app.ts, and add android:rounded-md to the pressable in src/app/habit-row.ts. -->

`ios:` and `android:` apply a class on one platform only. They match the `platform-ios` or
`platform-android` class that `mount()` puts on the root of a native app, as the preview does too.
For this design, give Android a smaller, medium-weight title, and iOS a small uppercase count.
These are design choices, not platform rules:

```html
<text class="pt-4 text-3xl font-bold text-zinc-900 android:text-2xl android:font-medium">
  Today
</text>
<text class="text-zinc-500 ios:text-xs ios:font-semibold ios:uppercase">
  {{ remaining() }} left to do
</text>
```

Then add `android:rounded-md` to the pressable in `habit-row.ts`, for squarer corners on Android.

The same app runs on macOS through the desktop host, where `macos:` matches `platform-macos`. A Mac
reads smaller type and tighter rows than a phone, so `macos:text-[13px]` or `macos:py-2` is how an
app reaches Mac sizes. The preview shows a phone, so these change nothing in it.

**Try it:** switch the preview between iOS and Android to compare. Then add `macos:text-[13px]` to
the title, and watch it change nothing in the preview.

## Follow the phone into dark mode

**Task:** Put the `dark` class on the root, and give the screen, the title and the rows `dark:`
colors.

<!-- prompt: In my Angular Native app, which is set up with @ng-native/tailwind, add dark: classes: dark:bg-black on the screen <view> and dark:text-white on the Today title in src/app/app.ts, and dark:bg-zinc-900 dark:active:bg-zinc-800 on the pressable and dark:text-white on the name text in src/app/habit-row.ts. If src/main.ts does not call watchConditions(app.engine), inject ColorScheme from @ng-native/device in App, add protected readonly dark = computed(() => this.scheme.current() === 'dark'), and put host: { '[class.dark]': 'dark()' } on App. -->

`dark:` applies beneath an element with the `dark` class. In an app generated from the template,
`src/main.ts` calls `watchConditions(app.engine)`, which keeps that class on the root in step with
the system's color scheme, so `dark:` follows the phone with nothing more to write. This preview
does not run that bootstrap. It reports its Dark setting through `ColorScheme` from
`@ng-native/device`, so here `App` puts the class on its own host element, which is the root:

```ts
import { Component, computed, inject, signal } from '@angular/core';
import { ColorScheme } from '@ng-native/device';

@Component({
  // ...
  host: { '[class.dark]': 'dark()' },
})
export class App {
  private readonly scheme = inject(ColorScheme);
  protected readonly dark = computed(() => this.scheme.current() === 'dark');
}
```

An app with a theme switch of its own works the same way on a device: it calls
`watchConditions(app.engine, { darkClass: false })` and puts the class on its root itself.

Then give the screen, the title and the rows their dark colors: `dark:bg-black` on the screen,
`dark:text-white` on the text, `dark:bg-zinc-900` and `dark:active:bg-zinc-800` on the row. The
preview's Dark setting changes what `ColorScheme` reports, and nothing else.

**Try it:** take the `host` line out of `App`, and flip the preview's Dark setting. Watch the screen
stay light: nothing puts the `dark` class on the root.
