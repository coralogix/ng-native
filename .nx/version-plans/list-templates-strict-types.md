---
__default__: patch
---

With `strictTemplates` on, as apps made from the template have it, a `sectionHeader`, `sectionItem`, `sectionSeparator`, `sectionEdgeSeparator`, `sectionFooter` or `virtualListSeparator` template that reads a property of what it is given, such as `{{ item.name }}`, no longer fails the app's type-check with "Object is of type 'unknown'".

What these templates are given is now `any`, as in a `treeItem` template, so the properties read inside them are not type-checked: a misspelt `{{ item.nmae }}` compiles.

`SectionHeader`, `SectionItem`, `SectionSeparator`, `SectionEdgeSeparator`, `SectionFooter` and `VirtualListSeparator` no longer default their type parameters to `unknown`, so one used as a type annotation without type arguments now fails with TS2314 ("Generic type requires type arguments"). Give it the row and section types, such as `SectionItem<Show, Season>`.
