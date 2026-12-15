import { Component } from '@angular/core';
import type { Routes } from '@angular/router';
import { Text } from '../../components/src/text.ts';
import { NativeStackOutlet } from '../../router/src/native-stack-outlet.ts';

@Component({
  selector: 'x-sheet-background-shell',
  imports: [NativeStackOutlet],
  template: `<native-stack-outlet />`,
})
export class SheetBackgroundShell {}

/** A page that paints nothing behind itself, as one written for iOS 26's sheet does. */
@Component({ selector: 'x-bare', imports: [Text], template: `<text>bare</text>` })
export class Bare {}

/** A page that paints its own background from its stylesheet. */
@Component({
  selector: 'x-painted',
  imports: [Text],
  styles: ':host { background-color: #ff0000; }',
  template: `<text>painted</text>`,
})
export class Painted {}

/** A page that binds its own background inline. */
@Component({
  selector: 'x-bound',
  imports: [Text],
  host: { '[style.background-color]': "'#00ff00'" },
  template: `<text>bound</text>`,
})
export class Bound {}

@Component({
  selector: 'x-sheet-background-stack',
  imports: [NativeStackOutlet],
  template: `<native-stack-outlet />`,
})
export class Stack {}

export const routes: Routes = [
  { path: '', component: Bare },
  { path: 'bare', component: Bare },
  { path: 'painted', component: Painted },
  { path: 'bound', component: Bound },
  {
    path: 'stack',
    component: Stack,
    children: [
      { path: '', component: Bare },
      { path: 'next', component: Bare },
    ],
  },
];
