import { useEffect, useState } from "react";

type ImagePreviewProps = {
  src: string;
  blob: Blob | null;
  name: string;
};

function isHeifName(name: string): boolean {
  return /\.(?:heic|heif)$/i.test(name);
}

export default function ImagePreview({ src, blob, name }: ImagePreviewProps) {
  const [displayUrl, setDisplayUrl] = useState(src);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("ready");

  useEffect(() => {
    let cancelled = false;
    let convertedUrl = "";

    if (!isHeifName(name)) {
      setDisplayUrl(src);
      setStatus("ready");
      return;
    }

    setDisplayUrl("");
    setStatus("loading");

    const convert = async () => {
      try {
        const sourceBlob: Blob = blob ?? await fetch(src).then((response) => {
          if (!response.ok) throw new Error("อ่านไฟล์ภาพไม่สำเร็จ");
          return response.blob();
        });
        const { default: heic2any } = await import("heic2any");
        const result = await heic2any({ blob: sourceBlob, toType: "image/jpeg", quality: 0.92 });
        const jpeg = Array.isArray(result) ? result[0] : result;
        if (!jpeg) throw new Error("แปลงภาพ HEIC ไม่สำเร็จ");
        const objectUrl = URL.createObjectURL(jpeg);
        if (cancelled) {
          URL.revokeObjectURL(objectUrl);
          return;
        }
        convertedUrl = objectUrl;
        setDisplayUrl(objectUrl);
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
  }, [blob, name, src]);

  if (status === "loading") {
    return <div className="papra-preview-message" role="status">กำลังแปลงภาพ iPhone เพื่อแสดงตัวอย่าง…</div>;
  }

  if (status === "error") {
    return <div className="papra-preview-message" role="alert"><strong>แสดงตัวอย่าง HEIC ไม่สำเร็จ</strong><p>ไฟล์ต้นฉบับยังอยู่ในคลัง สามารถดาวน์โหลดเพื่อเปิดด้วยแอป Photos ได้</p><a href={src} download={name}>ดาวน์โหลดภาพต้นฉบับ</a></div>;
  }

  return <img className="document-image-preview" src={displayUrl} alt={name} />;
}
