import { Component } from '@angular/core';
import type { Routes } from '@angular/router';
import { KeyboardAvoidingView } from '../../components/src/keyboard-avoiding-view.ts';
import { KeyboardDock } from '../../components/src/keyboard-dock.ts';
import { Text } from '../../components/src/text.ts';
import { TextInput } from '../../components/src/text-input.ts';
import { NativeStackOutlet } from '../../router/src/native-stack-outlet.ts';

@Component({
  selector: 'x-docked-shell',
  imports: [NativeStackOutlet],
  template: `<native-stack-outlet />`,
})
export class DockedShell {}

/** A thread: a transcript and its composer, docked on the keyboard. */
@Component({
  selector: 'x-thread',
  imports: [KeyboardDock, Text, TextInput],
  template: `
    <text>thread</text>
    <keyboard-dock><text-input nativeID="composer" /></keyboard-dock>
  `,
})
export class Thread {}

/** Whatever the thread opens: a profile pushed, or a sheet presented. */
@Component({ selector: 'x-profile', imports: [Text], template: `<text>profile</text>` })
export class Profile {}

/** A composer docked on the keyboard, presented as a sheet. */
@Component({
  selector: 'x-sheet-thread',
  imports: [KeyboardDock, Text, TextInput],
  template: `
    <text>sheet thread</text>
    <keyboard-dock nativeID="sheet-dock"><text-input nativeID="sheet-composer" /></keyboard-dock>
  `,
})
export class SheetThread {}

/** A form that keeps clear of the keyboard, presented as a sheet. */
@Component({
  selector: 'x-sheet-form',
  imports: [KeyboardAvoidingView, TextInput],
  template: `
    <keyboard-avoiding-view nativeID="sheet-avoider" behavior="padding">
      <text-input nativeID="sheet-field" />
    </keyboard-avoiding-view>
  `,
})
export class SheetForm {}

export const dockedRoutes: Routes = [
  { path: '', component: Thread },
  { path: 'profile', component: Profile },
  { path: 'sheet-thread', component: SheetThread },
  { path: 'sheet-form', component: SheetForm },
];
