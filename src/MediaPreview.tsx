type MediaPreviewProps = {
  src: string;
  mimeType: string;
  name: string;
};

export default function MediaPreview({ src, mimeType, name }: MediaPreviewProps) {
  if (mimeType.startsWith("video/")) {
    return (
      <div className="media-preview" aria-label={`ตัวอย่างวิดีโอ ${name}`}>
        <video className="media-preview-video" src={src} controls playsInline preload="metadata">
          เบราว์เซอร์นี้ไม่รองรับการเล่นวิดีโอชนิดนี้
        </video>
        <p className="media-preview-caption">{name}</p>
      </div>
    );
  }

  return (
    <div className="media-preview" aria-label={`ตัวอย่างเสียง ${name}`}>
      <audio className="media-preview-audio" src={src} controls preload="metadata">
        เบราว์เซอร์นี้ไม่รองรับการเล่นเสียงชนิดนี้
      </audio>
      <p className="media-preview-caption">{name}</p>
    </div>
  );
}
