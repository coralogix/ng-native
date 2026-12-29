---
__default__: patch
---

On the macOS and Linux desktop hosts, text in an `@font-face` family loaded with `loadFonts()` now draws in the face its `font-weight` and `font-style` pick, instead of every weight and style drawing in the Regular face.

The engine names the face it matched (`Nunito Sans-700`) and drops the weight and style that face draws. Both hosts mapped that name back to the whole family and picked a face by the weight that was no longer there. A name a face was loaded under now draws that face when the text names no weight or style, as on iOS and Android; a weight the text does name is still picked among the family's faces, slanted where the face is, as for an `@font-face` that covers a weight range.

Text in an `@font-face` that covers a weight range and names no `font-weight` is given the weight it matched (400, or the nearest the range has), so the desktop hosts draw that instance rather than the font's default one, which is Thin in many variable fonts.
