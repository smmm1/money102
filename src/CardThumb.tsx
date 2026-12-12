import { useEffect, useState } from "react";
import { Icon, kindIconName } from "./icons";

type Props = { name: string; mimeType?: string | null; kind: string; load: () => Promise<Blob> };

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|avif)$/i;

export function isImageDoc(name: string, mimeType?: string | null) {
  return (mimeType || "").startsWith("image/") || IMAGE_EXT.test(name);
}

export default function CardThumb({ name, mimeType, kind, load }: Props) {
  const [url, setUrl] = useState<string | null>(null);
  const image = isImageDoc(name, mimeType);

  useEffect(() => {
    if (!image) return;
    let alive = true;
    let objectUrl: string | null = null;
    load()
      .then((blob) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
    // load identity changes per render; the document id/name is the real key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, mimeType, image]);

  if (image && url) return <img src={url} alt="" loading="lazy" className="v2-thumb-img" />;
  return <Icon name={kindIconName(kind)} size={14} />;
}
