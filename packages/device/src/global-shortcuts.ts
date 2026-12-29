/**
 * System-wide shortcuts on macOS: a chord that reaches the app while another app is in front, as
 * a media player's play key or a launcher's summon key does. Written as `[shortcut]` writes
 * one (`mod+shift+k`, `mod+alt+ArrowRight`). Absent on every other OS, where `register` answers
 * null.
 *
 * The host contract, on the `NgNativeGlobalShortcuts` module: `register(id, chord)` takes the
 * chord `parseShortcut` reads and answers whether the OS gave it; `unregister(id)` gives it back.
 * `{ type: 'press', id }` arrives on `ngNativeGlobalShortcuts`. A reloaded app's are given back.
 */
import { InjectionToken, Service, inject, signal, type Signal } from '@angular/core';
import { reactNative } from './react-native.ts';
import { parseShortcut, type ParsedShortcut } from './shortcut.ts';

export interface NativeGlobalShortcuts {
  register(id: number, chord: ParsedShortcut): boolean;
  unregister(id: number): void;
  subscribe(listener: (event: { type: 'press'; id: number }) => void): () => void;
}

interface GlobalShortcutsTurboModule {
  register?(id: number, chord: ParsedShortcut): boolean;
  unregister?(id: number): void;
}

function globalShortcutsSource(): NativeGlobalShortcuts | null {
  const native = reactNative();
  const module = native?.TurboModuleRegistry?.get?.('NgNativeGlobalShortcuts') as
    GlobalShortcutsTurboModule | null | undefined;
  if (!module) return null;
  return {
    register: (id, chord) => module.register?.(id, chord) === true,
    unregister: (id) => module.unregister?.(id),
    subscribe: (listener) => {
      const subscription = native?.DeviceEventEmitter?.addListener(
        'ngNativeGlobalShortcuts',
        (event) => listener(event as { type: 'press'; id: number }),
      );
      return () => subscription?.remove();
    },
  };
}

/** One count for every instance, as the host knows each id from any of them. */
let nextId = 1;

@Service()
export class GlobalShortcuts {
  /** Overridden in a test with a fake host. */
  static readonly SOURCE = new InjectionToken<NativeGlobalShortcuts | null>(
    'angular-native.globalShortcutsSource',
    { factory: globalShortcutsSource },
  );

  private readonly native = inject(GlobalShortcuts.SOURCE);
  private readonly actions = new Map<number, () => void>();
  private readonly unsubscribe =
    this.native?.subscribe((event) => this.actions.get(event.id)?.()) ?? null;

  /** Whether the app can take system-wide shortcuts: macOS. */
  readonly available: Signal<boolean> = signal(this.native !== null).asReadonly();

  /**
   * Run `action` each time `shortcut` is pressed, whichever app is in front. Answers the function
   * that gives the shortcut back, or null where there are none or the OS refused it, as it does a
   * chord this app already holds. A chord another app holds is not refused, and cannot be told. `mod` is Cmd. Where there are shortcuts, throws on one that names no
   * key, as `[shortcut]` does.
   */
  register(shortcut: string, action: () => void): (() => void) | null {
    const native = this.native;
    if (!native) return null;
    const chord = parseShortcut(shortcut, 'macos');
    const id = nextId++;
    if (!native.register(id, chord)) return null;
    this.actions.set(id, action);
    return () => {
      if (this.actions.delete(id)) native.unregister(id);
    };
  }

  ngOnDestroy(): void {
    this.unsubscribe?.();
    for (const id of this.actions.keys()) this.native?.unregister(id);
    this.actions.clear();
  }
}
