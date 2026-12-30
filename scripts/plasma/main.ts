import './runtime.mjs';
import { mount } from '@ng-native/platform';
import { parseColor, registerPlatformComponents } from '@ng-native/fabric';
import { App } from '../../template/src/app/app.ts';
import { createManager } from './manager.mjs';
registerPlatformComponents('ios');
const manager = createManager(globalThis.commit);
globalThis.dispatch = manager.dispatch;
mount(1, App, manager, {
  processColor(value) {
    if (typeof value === 'number') return value;
    const rgba = parseColor(value);
    if (!rgba) return undefined;
    const [r, g, b, a] = rgba;
    return ((Math.round(a * 255) << 24) | (r << 16) | (g << 8) | b) >>> 0;
  },
});
