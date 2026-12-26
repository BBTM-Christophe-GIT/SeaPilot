import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useVesselDay } from './useVesselDay';

describe('useVesselDay', () => {
  afterEach(() => { vi.useRealTimers(); });

  it.each(['focus', 'pageshow', 'visibilitychange'])('catches up on %s after a suspended tab wakes', event => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-12-30T09:00:00Z'));
    const { result, unmount } = renderHook(useVesselDay);
    expect(result.current).toBe('2027-12-30');
    vi.setSystemTime(new Date('2027-12-31T23:05:00Z'));
    const target = event === 'visibilitychange' ? document : window;
    act(() => { target.dispatchEvent(new Event(event)); });
    expect(result.current).toBe('2028-01-01');
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
