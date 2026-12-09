import { useEffect, useRef, useState } from "react";
import Uppy from "@uppy/core";
import XHRUpload from "@uppy/xhr-upload";
import Dashboard from "@uppy/react/dashboard";
import "@uppy/core/css/style.min.css";
import "@uppy/dashboard/css/style.min.css";

type UploadDashboardProps = {
  apiBase: string;
  token: string;
  initialFiles: File[];
  onUploaded: (count: number, hasFailures: boolean) => void;
  onUploadingChange: (uploading: boolean) => void;
};

export default function UploadDashboard({
  apiBase,
  token,
  initialFiles,
  onUploaded,
  onUploadingChange,
}: UploadDashboardProps) {
  const [uppy, setUppy] = useState<Uppy | null>(null);
  const [initError, setInitError] = useState("");
  const onUploadedRef = useRef(onUploaded);
  const onUploadingChangeRef = useRef(onUploadingChange);
  const successfulIdsRef = useRef(new Set<string>());

  useEffect(() => { onUploadedRef.current = onUploaded; }, [onUploaded]);
  useEffect(() => { onUploadingChangeRef.current = onUploadingChange; }, [onUploadingChange]);

  useEffect(() => {
    if (!apiBase || !token) {
      setInitError("เซสชันหมดอายุหรือยังไม่ได้เชื่อมต่อ API กรุณาเข้าสู่ระบบใหม่แล้วลองอีกครั้ง");
      return;
    }
    setInitError("");
    let instance: Uppy;
    try {
      instance = new Uppy({
        id: "backupmilky-upload",
        autoProceed: false,
        restrictions: {
          maxFileSize: 25 * 1024 * 1024,
          maxNumberOfFiles: 100,
        },
        locale: {
          pluralize: (count: number) => count === 1 ? 0 : 1,
          strings: {
            dropHereOr: "วางไฟล์ที่นี่ หรือ %{browse}",
            browse: "เลือกไฟล์",
            upload: "อัปโหลด",
            complete: "อัปโหลดเสร็จแล้ว",
            done: "เสร็จสิ้น",
            cancel: "ยกเลิก",
            retry: "ลองอีกครั้ง",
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
      endpoint: `${apiBase.replace(/\/+$/, "")}/api/documents`,
      fieldName: "file",
      formData: true,
      limit: 1,
      timeout: 120_000,
      headers: { Authorization: `Bearer ${token}` },
        allowedMetaFields: ["name"],
      });
    } catch (error) {
      setInitError(error instanceof Error ? error.message : "เตรียมระบบอัปโหลดไม่สำเร็จ");
      return;
    }

    instance.on("file-added", (file) => {
      if (!file.meta.name) instance.setFileMeta(file.id, { name: file.name });
    });
    instance.on("upload", () => onUploadingChangeRef.current(true));
    instance.on("cancel-all", () => onUploadingChangeRef.current(false));
    instance.on("complete", (result) => {
      onUploadingChangeRef.current(false);
      const successful = result.successful ?? [];
      const failed = result.failed ?? [];
      if (successful.length === 0 && failed.length === 0) return;
      for (const file of successful) successfulIdsRef.current.add(file.id);
      // Refresh the archive after partial success too, but keep the dashboard
      // open while failed files remain so the user can retry them.
      onUploadedRef.current(successfulIdsRef.current.size, failed.length > 0);
    });
    setUppy(instance);
    return () => {
      onUploadingChangeRef.current(false);
      instance.destroy();
      setUppy(null);
    };
  }, [apiBase, token]);

  useEffect(() => {
    if (!uppy) return;
    for (const file of initialFiles) {
      if (uppy.getFiles().some((item) => item.data === file)) continue;
      try {
        uppy.addFile({
          name: file.name,
          type: file.type,
          data: file,
          meta: { name: file.name },
          source: "backupmilky-drop",
        });
      } catch {
        // Uppy reports duplicate and restriction errors in its own interface.
      }
    }
  }, [uppy, initialFiles]);

  if (initError) {
    return <div className="uppy-loading" role="alert"><strong>เตรียมระบบอัปโหลดไม่ได้</strong><span>{initError}</span></div>;
  }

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
        hideProgressDetails={false}
      />
    </div>
  );
}
