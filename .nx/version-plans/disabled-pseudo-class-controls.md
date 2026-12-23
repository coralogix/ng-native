---
__default__: patch
---

A disabled `<pressable>`, `<touchable-opacity>`, `<native-button>`, `<text-input>` or `PressBehavior` host now matches `:disabled` in a stylesheet, as a disabled `<switch>` already did.

These controls take `disabled` as an input, so it never reached the node, and a `:disabled` rule compiled, shipped and never applied. Each now also commits `disabled: true` while it is disabled, and no `disabled` while it is enabled, and the engine reads that prop for `:disabled`. A `readonly` or not `editable` field does not match, as a read-only `<input>` does not in Chrome, and a `<text>` still does not, as a `<span>` does not.

On the web host, `disabled` is the DOM property on a `<button>` or an `<input>`, so a disabled `<text-input>` or `<native-button>` is now a disabled `<input>` or `<button>`, and an enabled one is never disabled by a `disabled="false"` attribute.
