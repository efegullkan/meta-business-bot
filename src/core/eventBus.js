import { EventEmitter } from 'node:events';

/**
 * Application-wide event bus.
 * Events: `log` (logger entries) and `activity` (processed webhook events).
 * Used by the dashboard's live stream (Server-Sent Events).
 */
export class EventBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(100);
  }
}
