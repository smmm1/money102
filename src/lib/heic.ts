// HEIC/HEIF photos (common from iPhones) do not display in most browsers.
// Convert them to JPEG in the browser so they can be previewed and thumbnailed.
export function isHeicDoc(name: string, mimeType?: string | null): boolean {
  return /\.(heic|heif)$/i.test(name) || /^image\/hei[cf]/i.test(mimeType || "");
}

// Some browsers (for example Safari on iPhone) can show HEIC natively, so try that first.
function browserCanShow(blob: Blob): Promise<boolean> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    const done = (ok: boolean) => { URL.revokeObjectURL(url); resolve(ok); };
    img.onload = () => done(img.naturalWidth > 0);
    img.onerror = () => done(false);
    img.src = url;
  });
}

export async function displayableImage(blob: Blob, name: string, mimeType?: string | null): Promise<Blob> {
  if (!isHeicDoc(name, mimeType)) return blob;
  if (await browserCanShow(blob)) return blob;
  const { default: heic2any } = await import("heic2any");
  const out = await heic2any({ blob, toType: "image/png" });
  return Array.isArray(out) ? out[0] : out;
}
