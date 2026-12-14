// HEIC/HEIF photos (common from iPhones) do not display in most browsers.
// Convert them to JPEG in the browser so they can be previewed and thumbnailed.
export function isHeicDoc(name: string, mimeType?: string | null): boolean {
  return /\.(heic|heif)$/i.test(name) || /^image\/hei[cf]/i.test(mimeType || "");
}

export async function displayableImage(blob: Blob, name: string, mimeType?: string | null): Promise<Blob> {
  if (!isHeicDoc(name, mimeType)) return blob;
  const { default: heic2any } = await import("heic2any");
  const out = await heic2any({ blob, toType: "image/jpeg", quality: 0.9 });
  return Array.isArray(out) ? out[0] : out;
}
