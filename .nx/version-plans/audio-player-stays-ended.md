---
__default__: patch
---

`state().ended` of an `audioPlayer()` stays true after playback runs to the end, until the player plays again or gets another source, as a `videoPlayer()`'s does.

Before, it went back to false at the next status `expo-audio` sent, such as the one for muting or rewinding the stopped player, so a replay button shown from it could disappear.
