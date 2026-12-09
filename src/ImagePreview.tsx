import { useEffect, useState } from "react";
import heicWasmUrl from "@keeratita/heic-converter/wasm?url";

type ImagePreviewProps = {
  src: string;
  blob: Blob | null;
  name: string;
  cacheKey?: string;
};

type HeicConverterModule = typeof import("@keeratita/heic-converter");

let converterPromise: Promise<HeicConverterModule> | null = null;
let wasmBinaryPromise: Promise<ArrayBuffer> | null = null;
const convertedPreviewCache = new Map<string, Blob>();
const MAX_CACHED_PREVIEWS = 3;

function isHeifName(name: string): boolean {
  return /\.(?:heic|heif)$/i.test(name);
}

function getConverter(): Promise<HeicConverterModule> {
  if (!converterPromise) {
    converterPromise = import("@keeratita/heic-converter").catch((error) => {
      converterPromise = null;
      throw error;
    });
  }
  return converterPromise;
}

function getWasmBinary(): Promise<ArrayBuffer> {
  if (!wasmBinaryPromise) {
    wasmBinaryPromise = fetch(heicWasmUrl).then((response) => {
      if (!response.ok) throw new Error("โหลดตัวแปลงภาพไม่สำเร็จ");
      return response.arrayBuffer();
    }).catch((error) => {
      wasmBinaryPromise = null;
      throw error;
    });
  }
  return wasmBinaryPromise;
}

async function convertWithNativeDecoder(source: Blob): Promise<Blob | null> {
  if (typeof createImageBitmap !== "function") return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source);
  } catch {
    return null;
  }
  try {
    const scale = Math.min(1, 1920 / bitmap.width, 1920 / bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  } finally {
    bitmap.close();
  }
}

function rememberPreview(key: string, blob: Blob): void {
  convertedPreviewCache.delete(key);
  convertedPreviewCache.set(key, blob);
  while (convertedPreviewCache.size > MAX_CACHED_PREVIEWS) {
    const oldest = convertedPreviewCache.keys().next().value;
    if (oldest) convertedPreviewCache.delete(oldest);
  }
}

export default function ImagePreview({ src, blob, name, cacheKey = name }: ImagePreviewProps) {
  const [displayUrl, setDisplayUrl] = useState(src);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("ready");
  const [progress, setProgress] = useState(0);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let convertedUrl = "";

    if (!isHeifName(name)) {
      setDisplayUrl(src);
      setStatus("ready");
      return;
    }

    setDisplayUrl("");
    setProgress(0);
    setStatus("loading");

    const convert = async () => {
      try {
        const cached = convertedPreviewCache.get(cacheKey);
        let jpeg: Blob;

        if (cached) {
          // Reopening a recently viewed HEIC skips the expensive decode step.
          jpeg = cached;
        } else {
          const sourceBlob: Blob = blob ?? await fetch(src).then((response) => {
            if (!response.ok) throw new Error("อ่านไฟล์ภาพไม่สำเร็จ");
            return response.blob();
          });

          // Prefer the device/browser's native HEIF decoder when available.
          // Fall back to the bundled CSP-safe WASM decoder on unsupported browsers.
          const nativePreview = await convertWithNativeDecoder(sourceBlob);
          if (nativePreview && nativePreview.size > 0) {
            jpeg = nativePreview;
          } else {
            // Download/initialize the JS module and WASM binary concurrently.
            const [{ convertHeic, LibheifDecoder }, wasmBinary] = await Promise.all([
              getConverter(),
              getWasmBinary(),
            ]);
            const decoder = new LibheifDecoder({ wasmBinary });
            jpeg = await convertHeic(sourceBlob, {
              to: "jpeg",
              quality: 0.85,
              maxWidth: 1920,
              maxHeight: 1920,
              decoder,
              onProgress: (percent) => {
                if (!cancelled) setProgress(Math.max(0, Math.min(99, Math.round(percent))));
              },
            });
          }
          if (!jpeg || jpeg.size === 0) throw new Error("ไฟล์ภาพไม่มีข้อมูลที่แปลงได้");
          rememberPreview(cacheKey, jpeg);
        }

        const objectUrl = URL.createObjectURL(jpeg);
        if (cancelled) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        convertedUrl = objectUrl;
        setDisplayUrl(objectUrl);
        setProgress(100);
        setStatus("ready");
      } catch {
        if (!cancelled) setStatus("error");
      }
    };

    void convert();
    return () => {
      cancelled = true;
      if (convertedUrl) URL.revokeObjectURL(convertedUrl);
    };
  }, [blob, cacheKey, name, src, retry]);

  if (status === "loading") {
    return (
      <div className="papra-preview-message" role="status" aria-live="polite">
        กำลังแปลงภาพ iPhone เพื่อแสดงตัวอย่าง… {progress > 0 ? `${progress}%` : ""}
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="papra-preview-message" role="alert">
        <strong>แสดงตัวอย่าง HEIC ไม่สำเร็จ</strong>
        <p>ไฟล์ต้นฉบับยังอยู่ในคลัง ไม่ได้ถูกแก้ไข</p>
        <button type="button" onClick={() => setRetry((value) => value + 1)}>ลองแปลงอีกครั้ง</button>
        {" "}
        <a href={src} download={name}>ดาวน์โหลดภาพต้นฉบับ</a>
      </div>
    );
  }

  return <img className="document-image-preview" src={displayUrl} alt={name} />;
}
