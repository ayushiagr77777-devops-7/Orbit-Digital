import type { PubSub, Topic } from './PubSub';

/** Single-process PubSub. Fine for local dev and one Fargate task, not for several tasks. */
export class InMemoryPubSub implements PubSub {
  private listeners = new Map<Topic, Set<(p: unknown) => void>>();

  async publish(topic: Topic, payload: unknown): Promise<void> {
    for (const fn of this.listeners.get(topic) ?? []) fn(payload);
  }

  subscribe(topic: Topic): AsyncIterableIterator<unknown> {
    const queue: unknown[] = [];
    let wake: (() => void) | undefined;
    let done = false;

    const push = (p: unknown) => {
      queue.push(p);
      wake?.();
    };
    let set = this.listeners.get(topic);
    if (!set) this.listeners.set(topic, (set = new Set()));
    set.add(push);

    const cleanup = () => {
      done = true;
      set.delete(push);
      wake?.();
    };

    return {
      async next() {
        while (queue.length === 0 && !done) await new Promise<void>((r) => (wake = r));
        if (queue.length > 0) return { value: queue.shift(), done: false };
        return { value: undefined, done: true };
      },
      async return() {
        cleanup();
        return { value: undefined, done: true };
      },
      async throw(err) {
        cleanup();
        throw err;
      },
      [Symbol.asyncIterator]() {
        return this;
      },
    };
  }
}
