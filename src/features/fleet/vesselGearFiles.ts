// Shared file checks for the two sides of a towing diagram. Binary revision
// paths are resolved by separate RPCs with independent access rules.
const signatures = {
  png: [137, 80, 78, 71, 13, 10, 26, 10],
  jpg: [255, 216, 255],
  pdf: [37, 80, 68, 70, 45],
};
const imageLimit = 5 * 1024 * 1024;
const pdfLimit = 10 * 1024 * 1024;
const invalidImage = 'Le dessin doit être une image PNG ou JPEG valide de 5 Mo maximum.';
const invalidPdf = 'La courbe de charge doit être un PDF valide de 10 Mo maximum.';

export function validVesselFilePath(path: unknown, id: number, pdf = false): path is string {
  return typeof path === 'string' && path.startsWith(id + '/')
    && /^\d+\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(png|jpg|pdf)$/.test(path)
    && path.endsWith('.pdf') === pdf;
}

function readBinary(value: unknown, kind: keyof typeof signatures) {
  const maxBytes = kind === 'pdf' ? pdfLimit : imageLimit;
  const message = kind === 'pdf' ? invalidPdf : invalidImage;
  if (typeof value !== 'string' || value.length > Math.ceil(maxBytes / 3) * 4) throw new Error(message);
  let binary: string;
  try { binary = atob(value); }
  catch { throw new Error(message); }
  if (binary.length < 9 || binary.length > maxBytes
    || !signatures[kind].every((byte, index) => byte === binary.charCodeAt(index))) {
    throw new Error(message);
  }
  return binary;
}

export function decodeVesselFile(value: unknown, path: string) {
  const binary = readBinary(value, path.endsWith('.pdf') ? 'pdf' : path.endsWith('.png') ? 'png' : 'jpg');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function validateVesselDrawing(file: File) {
  if (!['image/png', 'image/jpeg'].includes(file.type) || !file.size || file.size > imageLimit) {
    throw new Error(invalidImage);
  }
}

export async function prepareVesselFile(file: File, pdf = false) {
  if (pdf) {
    if (file.type !== 'application/pdf' || !file.size || file.size > pdfLimit) throw new Error(invalidPdf);
  } else validateVesselDrawing(file);
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error(pdf ? invalidPdf : invalidImage));
    reader.readAsDataURL(file);
  });
  readBinary(base64, pdf ? 'pdf' : file.type === 'image/png' ? 'png' : 'jpg');
  if (!pdf && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      bitmap.close();
    } catch { throw new Error(invalidImage); }
  }
  return base64;
}
