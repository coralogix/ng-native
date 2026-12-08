import { Component } from '@angular/core';
import { ExpoLivePhoto } from '../../expo/src/expo-live-photo.ts';

/** A view of a module that is only on iOS, beside those `expo-views.ts` has, and a plain view. */
@Component({
  selector: 'x-apple-only-views',
  imports: [ExpoLivePhoto],
  template: `<expo-live-photo nativeID="live" /><view nativeID="view" />`,
})
export class AppleOnlyViews {}
