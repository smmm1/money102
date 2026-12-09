import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import heicWasmUrl from "@keeratita/heic-converter/wasm?url";

type ImagePreviewProps = {
  src: string;
  blob: Blob | null;
  name: string;
};

function isHeifName(name: string): boolean {
  return /\\.(?:heic|heif)$/i.test(name);
}

export default function ImagePreview({ src, blob, name }: ImagePreviewProps) {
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
        const sourceBlob: Blob = blob ?? await fetch(src).then((response) => {
          if (!response.ok) throw new Error("อ่านไฟล์ภาพไม่สำเร็จ");
          return response.blob();
        });
        const [{ convertHeic, LibheifDecoder }] = await Promise.all([
          import("@keeratita/heic-converter"),
        ]);
        const wasmResponse = await fetch(heicWasmUrl);
        if (!wasmResponse.ok) throw new Error("โหลดตัวแปลงภาพไม่สำเร็จ");
        const wasmBinary = await wasmResponse.arrayBuffer();
        const decoder = new LibheifDecoder({ wasmBinary });
        const jpeg = await convertHeic(sourceBlob, {
          to: "jpeg",
          quality: 0.9,
          maxWidth: 2560,
          maxHeight: 2560,
          decoder,
          onProgress: (percent) => {
            if (!cancelled) setProgress(Math.max(0, Math.min(99, Math.round(percent))));
          },
        });
        if (!jpeg || jpeg.size === 0) throw new Error("ไฟล์ภาพไม่มีข้อมูลที่แปลงได้");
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
  }, [blob, name, src, retry]);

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
