import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createHistoryStack,
  createPendingDeleteQueue,
  isEditableTarget,
} from '../undo';

describe('createPendingDeleteQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('commits scheduled deletion after delay expires', async () => {
    const queue = createPendingDeleteQueue({ defaultDelayMs: 8000, bindUnloadEvents: false });
    const commit = vi.fn().mockResolvedValue(undefined);

    queue.schedule({ key: 'trade:t1', commit });
    expect(queue.has('trade:t1')).toBe(true);
    expect(queue.getKeys()).toEqual(['trade:t1']);
    expect(commit).not.toHaveBeenCalled();

    vi.advanceTimersByTime(7999);
    expect(commit).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    await Promise.resolve();
    expect(commit).toHaveBeenCalledTimes(1);
    expect(queue.has('trade:t1')).toBe(false);
    expect(queue.getKeys()).toEqual([]);
  });

  it('cancels pending deletion without calling commit', async () => {
    const queue = createPendingDeleteQueue({ defaultDelayMs: 8000, bindUnloadEvents: false });
    const commit = vi.fn();

    queue.schedule({ key: 'notif:n1', commit });
    expect(queue.cancel('notif:n1')).toBe(true);
    expect(queue.cancel('notif:n1')).toBe(false);
    expect(queue.has('notif:n1')).toBe(false);

    vi.advanceTimersByTime(10000);
    await Promise.resolve();
    expect(commit).not.toHaveBeenCalled();
  });

  it('replaces existing timer cleanly when rescheduling the same key', async () => {
    const queue = createPendingDeleteQueue({ defaultDelayMs: 8000, bindUnloadEvents: false });
    const firstCommit = vi.fn();
    const secondCommit = vi.fn();

    queue.schedule({ key: 'item:1', commit: firstCommit, delayMs: 4000 });
    vi.advanceTimersByTime(3000);

    queue.schedule({ key: 'item:1', commit: secondCommit, delayMs: 8000 });
    vi.advanceTimersByTime(5000);
    await Promise.resolve();
    expect(firstCommit).not.toHaveBeenCalled();
    expect(secondCommit).not.toHaveBeenCalled();

    vi.advanceTimersByTime(3000);
    await Promise.resolve();
    expect(secondCommit).toHaveBeenCalledTimes(1);
  });

  it('flushes all pending deletes immediately on flushAll', async () => {
    const queue = createPendingDeleteQueue({ defaultDelayMs: 8000, bindUnloadEvents: false });
    const commitA = vi.fn().mockResolvedValue(undefined);
    const commitB = vi.fn().mockResolvedValue(undefined);

    queue.schedule({ key: 'a:1', commit: commitA });
    queue.schedule({ key: 'a:2', commit: commitB });
    queue.flushAll({ useKeepalive: false });

    await Promise.resolve();
    expect(commitA).toHaveBeenCalledTimes(1);
    expect(commitB).toHaveBeenCalledTimes(1);
    expect(queue.size()).toBe(0);
  });

  it('uses keepalive fetch when flushing during page unload', () => {
    const fetchSpy = vi.fn().mockResolvedValue({});
    vi.stubGlobal('fetch', fetchSpy);

    const queue = createPendingDeleteQueue({ defaultDelayMs: 8000, bindUnloadEvents: false });
    const commit = vi.fn();

    queue.schedule({
      key: 'trade:42',
      commit,
      keepaliveRequest: { path: '/api/trades/42', options: { method: 'DELETE' } },
    });

    queue.flushAll({ useKeepalive: true });
    expect(commit).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][0]).toContain('/api/trades/42');
    expect(fetchSpy.mock.calls[0][1].keepalive).toBe(true);
    expect(fetchSpy.mock.calls[0][1].method).toBe('DELETE');
  });

  it('notifies subscribers on schedule and cancel', () => {
    const queue = createPendingDeleteQueue({ bindUnloadEvents: false });
    const listener = vi.fn();
    const unsub = queue.subscribe(listener);

    queue.schedule({ key: 'k:1', commit: vi.fn() });
    queue.cancel('k:1');
    expect(listener).toHaveBeenCalledTimes(2);

    unsub();
    queue.schedule({ key: 'k:2', commit: vi.fn() });
    expect(listener).toHaveBeenCalledTimes(2);
    queue.destroy();
  });
});

describe('createHistoryStack', () => {
  it('pushes, pops in LIFO order, and caps at configured limit', () => {
    const stack = createHistoryStack(3);
    expect(stack.canUndo()).toBe(false);
    expect(stack.pop()).toBeUndefined();

    stack.push('s1');
    stack.push('s2');
    stack.push('s3');
    stack.push('s4');

    expect(stack.size()).toBe(3);
    expect(stack.canUndo()).toBe(true);
    expect(stack.pop()).toBe('s4');
    expect(stack.pop()).toBe('s3');
    expect(stack.pop()).toBe('s2');
    expect(stack.pop()).toBeUndefined();
    expect(stack.canUndo()).toBe(false);

    stack.push('s5');
    stack.clear();
    expect(stack.size()).toBe(0);
    expect(stack.canUndo()).toBe(false);
  });
});

describe('isEditableTarget', () => {
  it('returns true for form controls and contenteditable elements', () => {
    expect(isEditableTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isEditableTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: false })).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });
});
