---
__default__: patch
---

With `strictTemplates` on, as apps made from the template have it, a `sectionHeader`, `sectionItem`, `sectionSeparator`, `sectionEdgeSeparator`, `sectionFooter` or `virtualListSeparator` template can now read properties of what it is given, such as `{{ item.name }}`. These templates typed their context as `unknown`, so an app's type-check failed with "Object is of type 'unknown'".
