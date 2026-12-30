if (!globalThis.setTimeout) {
  let id = 0;
  const timers = new Map();
  globalThis.setTimeout = (fn, delay = 0, ...args) => {
    const key = ++id;
    timers.set(key, fn);
    globalThis.later(() => {
      if (timers.delete(key)) fn(...args);
    }, delay);
    return key;
  };
  globalThis.clearTimeout = (key) => timers.delete(key);
  globalThis.queueMicrotask = (fn) => Promise.resolve().then(fn);
  globalThis.requestAnimationFrame = (fn) => setTimeout(() => fn(Date.now()), 16);
  globalThis.cancelAnimationFrame = clearTimeout;
  globalThis.performance = { now: () => Date.now() };
}
