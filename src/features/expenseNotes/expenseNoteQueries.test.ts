import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchExpenseNotes, submitExpenseNote } from './expenseNoteQueries';
import { EXPENSE_NOTE_PREVIEW } from './expenseNotePreview';
import { ExpenseInputError, type ExpenseNoteInput } from './expenseNoteModel';

const pdf = vi.hoisted(() => vi.fn());
vi.mock('./expenseNotePdf', () => ({ generateExpenseNotePdf: pdf }));
const issued = { ...EXPENSE_NOTE_PREVIEW[0], id: 'aa100000-0000-4000-8000-000000000001', pdf_path: 'company/user/id/note.pdf', receipt_count: 1 };
const prepared = { ...issued, status: 'preparing', issued_at: null };
const input: ExpenseNoteInput = { id: issued.id, kind: 'expense', issuer_name: 'Camille Martin', issuer_person_id: 1, vessel_id: 1, expense_on: '2026-09-17', title: 'Test', description: '', payment_method: 'CB-Perso', amount: 25, receipt_count: 1, mileage: null };
const receipts = [new File(['%PDF-fixture'], 'justificatif.pdf', { type: 'application/pdf' })];
function chain(data: unknown, error: unknown = null) {
  const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data, error }), maybeSingle: vi.fn().mockResolvedValue({ data, error }) };
  return query;
}
beforeEach(() => { vi.clearAllMocks(); pdf.mockResolvedValue(new Blob(['%PDF-fixture'], { type: 'application/pdf' })); });
describe('issuance and history queries', () => {
  it('fetches every page instead of truncating the history at a server limit', async () => {
    const range = vi.fn().mockResolvedValueOnce({ data: Array.from({ length: 500 }, (_, i) => ({ ...issued, id: String(i) })), error: null }).mockResolvedValueOnce({ data: [issued], error: null });
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range };
    expect(await fetchExpenseNotes({ from: () => query } as never)).toHaveLength(501);
    expect(range).toHaveBeenNthCalledWith(2, 500, 999);
  });
  it('confirms an already issued attempt without another upload or insert', async () => {
    const insert = vi.fn(); const upload = vi.fn();
    const client = { from: () => ({ ...chain(issued), insert }), storage: { from: () => ({ upload }) } };
    expect(await submitExpenseNote(client as never, input, receipts)).toEqual(issued);
    expect(insert).not.toHaveBeenCalled(); expect(upload).not.toHaveBeenCalled(); expect(pdf).not.toHaveBeenCalled();
  });
  it('rejects issuance before any database operation when no file was selected', async () => {
    const from = vi.fn();
    await expect(submitExpenseNote({ from } as never, input, [])).rejects.toBeInstanceOf(ExpenseInputError);
    expect(from).not.toHaveBeenCalled();
  });
  it('uploads the canonical server note before marking it issued', async () => {
    const update = vi.fn(() => chain(issued)); const upload = vi.fn().mockResolvedValue({ error: null });
    const insert = vi.fn(() => chain(prepared));
    const from = vi.fn().mockReturnValueOnce(chain(null)).mockReturnValueOnce({ insert }).mockReturnValueOnce({ update });
    await expect(submitExpenseNote({ from, storage: { from: () => ({ upload }) } } as never, { ...input, receipt_count: 0 }, receipts)).resolves.toEqual(issued);
    expect(insert).toHaveBeenCalledWith(input);
    expect(pdf).toHaveBeenCalledWith(prepared, receipts);
    expect(upload.mock.invocationCallOrder[0]).toBeLessThan(update.mock.invocationCallOrder[0]);
  });
  it('does not mark the note issued when upload fails', async () => {
    const update = vi.fn();
    const from = vi.fn().mockReturnValueOnce(chain(prepared)).mockReturnValue({ update });
    const upload = vi.fn().mockResolvedValue({ error: { message: 'network lost', statusCode: '503' } });
    await expect(submitExpenseNote({ from, storage: { from: () => ({ upload }) } } as never, input, receipts)).rejects.toMatchObject({ message: 'network lost' });
    expect(update).not.toHaveBeenCalled();
  });
  it('allows correction of an invalid receipt before any upload or issuance', async () => {
    pdf.mockRejectedValueOnce(new Error('Justificatif illisible.'));
    const deletion = { eq: vi.fn().mockReturnThis() };
    const remove = vi.fn(() => deletion);
    const upload = vi.fn();
    const from = vi.fn().mockReturnValueOnce(chain(null))
      .mockReturnValueOnce({ insert: () => chain(prepared) }).mockReturnValueOnce({ delete: remove });
    await expect(submitExpenseNote({ from, storage: { from: () => ({ upload }) } } as never, input, receipts)).rejects.toBeInstanceOf(ExpenseInputError);
    expect(deletion.eq).toHaveBeenCalledWith('id', prepared.id);
    expect(deletion.eq).toHaveBeenCalledWith('status', 'preparing');
    expect(upload).not.toHaveBeenCalled();
  });
  it('can finish a retry after an upload response was lost', async () => {
    const update = vi.fn(() => chain(issued));
    const from = vi.fn().mockReturnValueOnce(chain(prepared)).mockReturnValueOnce({ update });
    const upload = vi.fn().mockResolvedValue({ error: { message: 'The resource already exists', statusCode: '409' } });
    await expect(submitExpenseNote({ from, storage: { from: () => ({ upload }) } } as never, input, receipts)).resolves.toEqual(issued);
  });
  it('resumes the same note and existing PDF after the server issuance check has been repaired', async () => {
    const missingPdf = { code: 'P0001', message: 'Le PDF doit être enregistré avant émission.' };
    const insert = vi.fn(() => chain(prepared));
    const failedIssue = vi.fn(() => chain(null, missingPdf));
    const issue = vi.fn(() => chain(issued));
    const from = vi.fn().mockReturnValueOnce(chain(null)).mockReturnValueOnce({ insert })
      .mockReturnValueOnce({ update: failedIssue }).mockReturnValueOnce(chain(prepared))
      .mockReturnValueOnce({ update: issue });
    const upload = vi.fn().mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: { message: 'The resource already exists', statusCode: '409' } });
    const client = { from, storage: { from: () => ({ upload }) } };
    await expect(submitExpenseNote(client as never, input, receipts)).rejects.toEqual(missingPdf);
    await expect(submitExpenseNote(client as never, input, receipts)).resolves.toEqual(issued);
    expect(insert).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenNthCalledWith(2, prepared.pdf_path, expect.any(Blob), expect.anything());
    expect(issue).toHaveBeenCalledWith({ status: 'issued' });
  });
});
