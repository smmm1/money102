export type DocumentKind = "PDF" | "Excel" | "Word" | "รูปภาพ" | "อื่นๆ";

export type DocumentRecord = {
  id: string;
  name: string;
  kind: DocumentKind;
  mimeType: string;
  size: number;
  sha256: string;
  pinned: boolean;
  folderId: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  purgeAt: string | null;
};

type DocumentListResponse = { documents: DocumentRecord[] };
export type ExtensionCount = { extension: string; count: number };
export type DocumentStats = { total: number; pinned: number; recent: number; trash: number; extensions: ExtensionCount[]; trashExtensions: ExtensionCount[] };
export type StorageUsage = {
  bucketName: string;
  usedBytes: number;
  fileVersions: number;
  freeLimitBytes: number;
  freeRemainingBytes: number;
  overFreeBytes: number;
  freeUsagePercent: number;
  measuredAt: string;
};
export type FolderRecord = { id: string; name: string; color: string; icon: string; fileCount: number; createdAt: string; updatedAt: string };
type FolderListResponse = { folders: FolderRecord[] };
type DocumentResponse = { document: DocumentRecord };
type OkResponse = { ok: true };
type ErrorResponse = { error?: string; duplicateId?: string; code?: string; requestId?: string };

const SMALL_UPLOAD_MAX_BYTES = 25 * 1024 * 1024;

export class DocumentApiError extends Error {
  status: number;
  duplicateId?: string;
  code?: string;
  requestId?: string;

  constructor(message: string, status: number, duplicateId?: string, code?: string, requestId?: string) {
    super(message);
    this.name = "DocumentApiError";
    this.status = status;
    this.duplicateId = duplicateId;
    this.code = code;
    this.requestId = requestId;
  }
}

export type DocumentApiOptions = {
  baseUrl: string;
  token: string;
};

export class DocumentApi {
  private readonly baseUrl: string;
  private readonly token: string;

  constructor(options: DocumentApiOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.token = options.token;
    if (!this.baseUrl) throw new Error("กรุณาตั้งค่า URL ของ Document API");
    if (!this.token) throw new Error("ไม่พบ session token กรุณาเข้าสู่ระบบใหม่");
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${this.token}`);
    if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, { ...init, headers, cache: "no-store" });
    } catch {
      throw new DocumentApiError("เบราว์เซอร์เชื่อมต่อ Document API ไม่สำเร็จ อาจเป็นปัญหาเครือข่ายหรือ CORS", 0, undefined, "NETWORK_OR_CORS");
    }

    const contentType = response.headers.get("Content-Type") || "";
    const payload = contentType.includes("application/json")
      ? await response.json().catch(() => ({}))
      : null;

    if (!response.ok) {
      const error = (payload || {}) as ErrorResponse;
      throw new DocumentApiError(
        error.error || `คำขอไม่สำเร็จ (HTTP ${response.status})`,
        response.status,
        error.duplicateId,
        typeof error.code === "string" ? error.code : undefined,
        typeof error.requestId === "string" ? error.requestId : undefined,
      );
    }
    return payload as T;
  }

  async getStats(): Promise<DocumentStats> { return this.request<DocumentStats>("/api/documents/stats"); }
  async getStorageUsage(): Promise<StorageUsage> { return this.request<StorageUsage>("/api/documents/storage"); }

  async list(options: { trash?: boolean; limit?: number } = {}): Promise<DocumentRecord[]> {
    const params = new URLSearchParams();
    if (options.trash) params.set("trash", "1");
    if (options.limit) params.set("limit", String(Math.min(500, Math.max(1, options.limit))));
    const serialized = params.toString();
    const query = serialized ? `?${serialized}` : "";
    const result = await this.request<DocumentListResponse>(`/api/documents${query}`);
    return result.documents;
  }


  // Reads every page (newest first) instead of stopping at the first 500 files.
  async listAll(options: { trash?: boolean } = {}): Promise<DocumentRecord[]> {
    const pageSize = 500;
    const maxFiles = 20000;
    const all: DocumentRecord[] = [];
    let cursor: string | null = null;
    while (all.length < maxFiles) {
      const params = new URLSearchParams({ limit: String(pageSize) });
      if (options.trash) params.set("trash", "1");
      if (cursor) params.set("before", cursor);
      const result = await this.request<DocumentListResponse>(`/api/documents?${params.toString()}`);
      all.push(...result.documents);
      if (result.documents.length < pageSize) break;
      cursor = result.documents[result.documents.length - 1].createdAt;
    }
    return all;
  }

  async getOrder(): Promise<string[]> {
    const result = await this.request<{ order: string[] }>("/api/documents/order");
    return result.order;
  }

  async saveOrder(order: string[]): Promise<string[]> {
    const result = await this.request<{ order: string[] }>("/api/documents/order", { method: "PUT", body: JSON.stringify({ order }) });
    return result.order;
  }

  async listFolders(): Promise<FolderRecord[]> {
    const result = await this.request<FolderListResponse>("/api/folders");
    return result.folders;
  }

  async createFolder(input: { name: string; color: string; icon: string }): Promise<FolderRecord> {
    const result = await this.request<{ folder: FolderRecord }>("/api/folders", { method: "POST", body: JSON.stringify(input) });
    return result.folder;
  }

  async updateFolder(id: string, input: Partial<Pick<FolderRecord, "name" | "color" | "icon">>): Promise<FolderRecord> {
    const result = await this.request<{ folder: FolderRecord }>(`/api/folders/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(input) });
    return result.folder;
  }

  async deleteFolder(id: string): Promise<OkResponse> {
    return this.request<OkResponse>(`/api/folders/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  async moveToFolder(id: string, folderId: string | null): Promise<DocumentRecord> {
    const result = await this.request<DocumentResponse>(`/api/documents/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ folderId }) });
    return result.document;
  }

  // Large files (over 25 MB) go straight from the browser to B2 using a short-lived signed URL.
  private async uploadLarge(file: File, name: string, onProgress?: (percent: number) => void): Promise<DocumentRecord> {
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    const sha256 = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
    const init = await this.request<{ id: string; uploadUrl: string }>("/api/documents/large/init", {
      method: "POST",
      body: JSON.stringify({ name, size: file.size, mimeType: file.type }),
    });
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", init.uploadUrl);
      xhr.timeout = 30 * 60_000;
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(Math.min(98, Math.round((event.loaded / event.total) * 100)));
      };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new DocumentApiError(
        `ส่งไฟล์ไปยังพื้นที่จัดเก็บไม่สำเร็จ (HTTP ${xhr.status})`, xhr.status, undefined, "B2_DIRECT_UPLOAD_FAILED",
      )));
      xhr.onerror = () => reject(new DocumentApiError(
        "ส่งไฟล์ไปยังพื้นที่จัดเก็บไม่สำเร็จ ตรวจสอบการเชื่อมต่อหรือการตั้งค่า CORS ของ B2",
        0, undefined, "B2_DIRECT_UPLOAD_NETWORK",
      ));
      xhr.ontimeout = () => reject(new DocumentApiError("การอัปโหลดใช้เวลานานเกินกำหนด", 0, undefined, "UPLOAD_TIMEOUT"));
      xhr.send(file);
    });
    const done = await this.request<DocumentResponse>("/api/documents/large/complete", {
      method: "POST",
      body: JSON.stringify({ id: init.id, name, size: file.size, sha256 }),
    });
    onProgress?.(100);
    return done.document;
  }

  async upload(file: File, name = file.name, onProgress?: (percent: number) => void): Promise<DocumentRecord> {
    if (file.size > SMALL_UPLOAD_MAX_BYTES) return this.uploadLarge(file, name, onProgress);
    const body = new FormData();
    body.set("file", file);
    body.set("name", name);

    return new Promise<DocumentRecord>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${this.baseUrl}/api/documents`);
      xhr.setRequestHeader("Authorization", `Bearer ${this.token}`);
      xhr.timeout = 120_000;
      xhr.withCredentials = false;
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      };
      xhr.onload = () => {
        let payload: (DocumentResponse & ErrorResponse) | null = null;
        try { payload = JSON.parse(xhr.responseText) as DocumentResponse & ErrorResponse; } catch { /* response may be empty or non-JSON */ }
        if (xhr.status >= 200 && xhr.status < 300 && payload?.document) {
          onProgress?.(100);
          const created = payload.document;
          if (file.size <= 2 * 1024 * 1024 && /\.(txt|csv|md|markdown|json|log|yaml|yml)$/i.test(name)) {
            void file.text().then((text) => this.request("/api/archive/index/" + encodeURIComponent(created.id), {
              method: "POST",
              body: JSON.stringify({ text }),
            })).catch(() => {});
          }
          resolve(created);
          return;
        }
        reject(new DocumentApiError(
          payload?.error || `อัปโหลดไม่สำเร็จ (HTTP ${xhr.status || "ไม่ทราบสถานะ"})`,
          xhr.status,
          payload?.duplicateId,
          payload?.code,
          payload?.requestId,
        ));
      };
      xhr.onerror = () => reject(new DocumentApiError(
        "เบราว์เซอร์ส่งไฟล์ไปยัง API ไม่สำเร็จ ตรวจพบความเป็นไปได้เรื่อง CORS หรือเครือข่าย",
        0,
        undefined,
        "UPLOAD_NETWORK_OR_CORS",
      ));
      xhr.ontimeout = () => reject(new DocumentApiError(
        "การอัปโหลดใช้เวลานานเกินกำหนด กรุณาตรวจสอบการเชื่อมต่อแล้วลองใหม่",
        0,
        undefined,
        "UPLOAD_TIMEOUT",
      ));
      xhr.onabort = () => reject(new DocumentApiError("การอัปโหลดถูกยกเลิก", 0, undefined, "UPLOAD_ABORTED"));
      xhr.send(body);
    });
  }

  async rename(id: string, name: string): Promise<DocumentRecord> {
    const result = await this.request<DocumentResponse>(`/api/documents/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    });
    return result.document;
  }

  async setPinned(id: string, pinned: boolean): Promise<DocumentRecord> {
    const result = await this.request<DocumentResponse>(`/api/documents/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ pinned }),
    });
    return result.document;
  }

  async moveToTrash(id: string): Promise<OkResponse> {
    return this.request<OkResponse>(`/api/documents/${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  async restore(id: string): Promise<OkResponse> {
    return this.request<OkResponse>(`/api/documents/${encodeURIComponent(id)}/restore`, { method: "POST" });
  }

  async deletePermanently(id: string): Promise<OkResponse> {
    return this.request<OkResponse>(`/api/documents/${encodeURIComponent(id)}/permanent`, { method: "DELETE" });
  }

  contentStream(id: string): { url: string; headers: Record<string, string> } {
    return {
      url: `${this.baseUrl}/api/documents/${encodeURIComponent(id)}/content`,
      headers: { Authorization: `Bearer ${this.token}` },
    };
  }

  async contentBlob(id: string): Promise<Blob> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/api/documents/${encodeURIComponent(id)}/content`, {
        headers: { Authorization: `Bearer ${this.token}` },
        cache: "no-store",
      });
    } catch {
      throw new DocumentApiError("เชื่อมต่อระบบจัดเก็บไฟล์เพื่อเปิดตัวอย่างไม่สำเร็จ กรุณาลองอีกครั้ง", 0, undefined, "CONTENT_NETWORK_ERROR");
    }
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as ErrorResponse;
      throw new DocumentApiError(payload.error || `เปิดไฟล์ไม่สำเร็จ (HTTP ${response.status})`, response.status);
    }
    return response.blob();
  }

  async contentUrl(id: string): Promise<string> {
    return URL.createObjectURL(await this.contentBlob(id));
  }
}

export function formatDocumentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = units[0];
  for (let index = 1; index < units.length && value >= 1024; index += 1) {
    value /= 1024;
    unit = units[index];
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${unit}`;
}
