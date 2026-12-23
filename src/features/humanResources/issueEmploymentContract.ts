import type { SupabaseClient } from '@supabase/supabase-js';
import type { EmploymentContractEmployerSignature } from './employmentContractPdf';
import { downloadEmploymentContractSigner, saveEmploymentContract, type SaveEmploymentContractInput } from './employmentContractQueries';
import { saveEmploymentContractBlob } from './EmploymentContractsSection';

/** Both initial contracts and renewals must be filed privately before download. */
export async function issueEmploymentContract(
  client: SupabaseClient,
  input: Omit<SaveEmploymentContractInput, 'file'>,
  render: (signature: EmploymentContractEmployerSignature) => Promise<Blob>,
) {
  const { signature, blob } = await downloadEmploymentContractSigner(client);
  const file = await render({ bytes: new Uint8Array(await blob.arrayBuffer()), mimeType: signature.mimeType });
  await saveEmploymentContract(client, {
    ...input, file, inputData: {
      ...input.inputData, employerRepresentative: signature.signerName, employerSignatureId: signature.id,
      employerSignerPersonId: signature.personId, employerSignatureSha256: signature.sha256,
    },
  });
  saveEmploymentContractBlob(file, input.fileName);
}
