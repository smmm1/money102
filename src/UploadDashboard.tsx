import { useEffect, useState } from "react";
import Uppy from "@uppy/core";
import XHRUpload from "@uppy/xhr-upload";
import Dashboard from "@uppy/react/dashboard";
import "@uppy/core/css/style.min.css";
import "@uppy/dashboard/css/style.min.css";

type UploadDashboardProps = {
  apiBase: string;
  token: string;
  initialFiles: File[];
  onUploaded: (count: number) => void;
};

export default function UploadDashboard({
  apiBase,
  token,
  initialFiles,
  onUploaded,
}: UploadDashboardProps) {
  const [uppy, setUppy] = useState<Uppy | null>(null);

  useEffect(() => {
    if (!apiBase || !token) return;
    const instance = new Uppy({
      id: "backupmilky-upload",
      autoProceed: false,
      restrictions: {
        maxFileSize: 25 * 1024 * 1024,
        maxNumberOfFiles: 100,
      },
      locale: {
        strings: {
          dropHereOr: "วางไฟล์ที่นี่ หรือ %{browse}",
          browse: "เลือกไฟล์",
          upload: "อัปโหลด",
          uploading: "กำลังอัปโหลด",
          complete: "อัปโหลดเสร็จแล้ว",
          done: "เสร็จสิ้น",
          cancel: "ยกเลิก",
          retry: "ลองอีกครั้ง",
          pause: "พัก",
          resume: "ทำต่อ",
          files: "ไฟล์",
          file: "ไฟล์",
          xFilesSelected: {
            0: "%{smart_count} ไฟล์ที่เลือก",
            1: "%{smart_count} ไฟล์ที่เลือก",
          },
          uploadXFiles: {
            0: "อัปโหลด %{smart_count} ไฟล์",
            1: "อัปโหลด %{smart_count} ไฟล์",
          },
        },
      },
    }).use(XHRUpload, {
      endpoint: `${apiBase.replace(/\\/+$/, "")}/api/documents`,
      fieldName: "file",
      formData: true,
      limit: 1,
      timeout: 120_000,
      headers: { Authorization: `Bearer ${token}` },
      allowedMetaFields: ["name"],
    });

    instance.on("complete", (result) => {
      if (result.successful.length > 0 && result.failed.length === 0) {
        onUploaded(result.successful.length);
      }
    });
    setUppy(instance);
    return () => {
      instance.destroy();
      setUppy(null);
    };
  }, [apiBase, token, onUploaded]);

  useEffect(() => {
    if (!uppy) return;
    for (const file of initialFiles) {
      if (uppy.getFiles().some((item) => item.data === file)) continue;
      try {
        uppy.addFile({
          name: file.name,
          type: file.type,
          data: file,
          source: "backupmilky-drop",
        });
      } catch {
        // Uppy reports duplicate and restriction errors in its own interface.
      }
    }
  }, [uppy, initialFiles]);

  if (!uppy) {
    return <div className="uppy-loading" role="status">กำลังเตรียมระบบอัปโหลด…</div>;
  }

  return (
    <div className="backupmilky-uppy">
      <Dashboard
        uppy={uppy}
        height={420}
        note="รองรับไฟล์สูงสุด 25 MB ต่อไฟล์ · ส่งทีละไฟล์เพื่อความเสถียร"
        proudlyDisplayPoweredByUppy={false}
        showProgressDetails
      />
    </div>
  );
}
