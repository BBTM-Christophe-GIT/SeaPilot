import type { SupabaseClient } from '@supabase/supabase-js';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PLANNING_HOLIDAY_PERMISSIONS } from './planningHolidayPermissions';
import { usePlanningOfficeHolidays } from './usePlanningOfficeHolidays';

const days = [{ date: '2026-12-25' }];
const permissions = { ...DEFAULT_PLANNING_HOLIDAY_PERMISSIONS, allowed: true };
const loaded = (enabled: boolean) => ({ data: { ...permissions, enabled }, error: null });

function mount(rpc: ReturnType<typeof vi.fn>, preview = false) {
  const client = { rpc } as unknown as SupabaseClient;
  return renderHook((id: string) => usePlanningOfficeHolidays(client, id, ['marin'], preview, days, []), {
    initialProps: 'first',
  });
}

describe('Personal office holiday display', () => {
  it('scopes the selection to the account even with one shared client and a late write response', async () => {
    let finish!: () => void;
    const pending = new Promise(resolve => { finish = () => resolve({ data: false, error: null }); });
    const rpc = vi.fn().mockResolvedValueOnce(loaded(true)).mockReturnValueOnce(pending)
      .mockResolvedValueOnce(loaded(true)).mockResolvedValueOnce(loaded(false));
    const { result, rerender } = mount(rpc);
    await waitFor(() => expect(result.current.enabled).toBe(true));
    let write!: Promise<void>;
    act(() => { write = result.current.toggle(); });
    expect(result.current.saving).toBe(true);
    expect(result.current.holidays).toBeNull();
    await act(() => result.current.toggle());
    expect(rpc).toHaveBeenCalledTimes(2);
    rerender('second');
    expect(result.current.allowed).toBe(false);
    await waitFor(() => expect(result.current.enabled).toBe(true));
    await act(async () => { finish(); await write; });
    expect(result.current.enabled).toBe(true);
    expect(result.current.saving).toBe(false);
    rerender('first');
    expect(result.current.holidays).toBeNull();
    await waitFor(() => expect(result.current.allowed).toBe(true));
    expect(result.current.enabled).toBe(false);
  });

  it('rolls back a rejected write, reports it and permits a retry', async () => {
    const rpc = vi.fn().mockResolvedValueOnce(loaded(true))
      .mockResolvedValueOnce({ data: null, error: new Error('Rejected') })
      .mockResolvedValueOnce({ data: false, error: null });
    const { result } = mount(rpc);
    await waitFor(() => expect(result.current.enabled).toBe(true));
    await act(() => result.current.toggle());
    expect(result.current.error).toContain('Réessayez');
    expect(result.current.holidays?.dates[0].title).toBe('Noël');
    await act(() => result.current.toggle());
    expect(result.current.error).toBe('');
    expect(result.current.enabled).toBe(false);
  });

  it('keeps the demo independent of signed-in preferences', async () => {
    const rpc = vi.fn();
    const { result } = mount(rpc, true);
    expect(result.current.enabled).toBe(false);
    await act(() => result.current.toggle());
    expect(result.current.enabled).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });
});
