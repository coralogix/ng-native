// The layout tests once more, with every engine checking that no box is laid out by something
// no declaration asked for: a sheet or a style the engine does not read for what it asks, which
// would leave an app that uses only that laid out by Yoga alone. See `Engine.asked`.
globalThis.ɵngNativeLayoutAsks = 'check';
// And with every element that would be made as a copy of one alike it made on its own as well,
// and the two compared: see `Engine.checkCopy`.
globalThis.ɵngNativeAlikeCheck = true;
