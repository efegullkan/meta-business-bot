/** Shared Server-Sent Events connection; views subscribe to `log` and `activity` events. */

const listeners = { log: new Set(), activity: new Set(), status: new Set() };
let source = null;

export function connectStream() {
  if (source) return;
  source = new EventSource('/api/stream');
  source.addEventListener('open', () => emit('status', 'open'));
  source.addEventListener('error', () => emit('status', 'error'));
  for (const type of ['log', 'activity']) {
    source.addEventListener(type, (event) => {
      try {
        emit(type, JSON.parse(event.data));
      } catch {
        /* ignore malformed frames */
      }
    });
  }
}

export function disconnectStream() {
  source?.close();
  source = null;
}

function emit(type, data) {
  for (const fn of listeners[type]) fn(data);
}

/** Returns an unsubscribe function. */
export function subscribe(type, fn) {
  listeners[type].add(fn);
  return () => listeners[type].delete(fn);
}
