import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { saveWithAttachment, validateAttachment } from './privateAttachments';

function fixture() {
  const upload = vi.fn().mockResolvedValue({ error: null });
  const remove = vi.fn().mockResolvedValue({ error: null });
  const from = vi.fn(() => ({ upload, remove }));
  const rpc = vi.fn().mockResolvedValue({ data: 27, error: null });
  return { client: { storage: { from }, rpc } as unknown as SupabaseClient, upload, remove, from };
}

describe('private attachments', () => {
  it.each(['../convocation.pdf', '.pdf', 'html.exe', 'a.pdf.html', 'sans extension'])('rejects invalid file names %s', (name) => {
    expect(() => validateAttachment(new File(['x'], name))).toThrow();
  });

  it('rejects empty or oversized uploads before accessing storage', () => {
    expect(() => validateAttachment(new File([], 'vide.txt'))).toThrow('vide');
    expect(() => validateAttachment({ name: 'document.pdf', size: 20 * 1024 * 1024 + 1 } as File)).toThrow('20 Mo');
  });

  it('keeps an unchanged file, drops an explicitly detached one only after saving', async () => {
    const { client, from, remove } = fixture();
    const save = vi.fn().mockResolvedValue('ok');
    await saveWithAttachment(client, 'hr-action-attachments', 18, undefined, 'first', save);
    expect(save).toHaveBeenLastCalledWith({});
    expect(from).not.toHaveBeenCalled();
    await saveWithAttachment(client, 'hr-action-attachments', 18, null, 'first', save);
    expect(save).toHaveBeenLastCalledWith({ attachment_path: null, attachment_name: null });
    expect(remove).toHaveBeenCalledWith(['first']);
    expect(remove.mock.invocationCallOrder[0]).toBeGreaterThan(save.mock.invocationCallOrder[1]);
  });

  it('does not save when upload fails and only cleans up the new object on save failure', async () => {
    const { client, upload, remove, from } = fixture();
    const file = new File(['report'], 'Rapport électricité.PDF');
    const save = vi.fn().mockRejectedValue(new Error('Conflict'));
    upload.mockResolvedValueOnce({ error: new Error() });
    await expect(saveWithAttachment(client, 'regulatory-attachments', 'safety', file, 'old', save)).rejects.toThrow('envoyer');
    expect(save).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    await expect(saveWithAttachment(client, 'regulatory-attachments', 'safety', file, 'old', save)).rejects.toThrow('Conflict');
    const path = upload.mock.calls[1][0];
    expect(path).toMatch(/^27\/safety\/[0-9a-f-]{36}$/);
    expect(from).toHaveBeenCalledWith('regulatory-attachments');
    expect(save).toHaveBeenCalledWith({ attachment_path: path, attachment_name: file.name });
    expect(remove).toHaveBeenCalledExactlyOnceWith([path]);
  });
});
