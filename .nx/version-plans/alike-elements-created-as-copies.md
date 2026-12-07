---
__default__: patch
---

A list whose rows are alike is created faster. A new element that is alike a sibling created earlier in the same commit under the same parent, in its classes, its props and everything inside it, is now created as a copy of what that sibling came to, instead of being matched against the stylesheets, styled and merged again. The text in each row is still its own. On the iOS simulator in a release build, appending 1,000 rows of a view holding two texts takes about 360 ms instead of 420 ms, and creating 10,000 about 3.2 s instead of 3.8 s.

An element is created as before when it or something inside it has an inline or bound style, a transition, an animation or a text input, when a prop it sets differs from its sibling's, and when a selector that reads an element's siblings or children, such as `:nth-child()`, `:first-child`, `+`, `~`, `:has()` or `:empty`, can match it. So are the new children of a parent that come in more than four kinds by turns, and the rest of a parent's new children once seventeen in a row were alike none before them. Nothing is copied in an app whose stylesheets draw a `::before` or `::after`, or ask for a layout the engine works out itself, such as `display: block` or `display: grid`.
