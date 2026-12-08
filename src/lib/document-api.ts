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
export type FolderRecord = { id: string; name: string; color: string; icon: string; fileCount: number; createdAt: string; updatedAt: string };
type FolderListResponse = { folders: FolderRecord[] };
type DocumentResponse = { document: DocumentRecord };
type OkResponse = { ok: true };
type ErrorResponse = { error?: string; duplicateId?: string };

export class DocumentApiError extends Error {
  status: number;
  duplicateId?: string;

  constructor(message: string, status: number, duplicateId?: string) {
    super(message);
    this.name = "DocumentApiError";
    this.status = status;
    this.duplicateId = duplicateId;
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
      throw new DocumentApiError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ต", 0);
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
      );
    }
    return payload as T;
  }

  async getStats(): Promise<DocumentStats> { return this.request<DocumentStats>("/api/documents/stats"); }

  async list(options: { trash?: boolean; limit?: number } = {}): Promise<DocumentRecord[]> {
    const params = new URLSearchParams();
    if (options.trash) params.set("trash", "1");
    if (options.limit) params.set("limit", String(Math.min(500, Math.max(1, options.limit))));
    const serialized = params.toString();
    const query = serialized ? `?${serialized}` : "";
    const result = await this.request<DocumentListResponse>(`/api/documents${query}`);
    return result.documents;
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

  async upload(file: File, name = file.name): Promise<DocumentRecord> {
    const body = new FormData();
    body.set("file", file);
    body.set("name", name);
    const result = await this.request<DocumentResponse>("/api/documents", { method: "POST", body });
    return result.document;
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

  async contentUrl(id: string): Promise<string> {
    const response = await fetch(`${this.baseUrl}/api/documents/${encodeURIComponent(id)}/content`, {
      headers: { Authorization: `Bearer ${this.token}` },
      cache: "no-store",
    });
    if (!response.ok) {
      const payload = (await response.json().catch(() => ({}))) as ErrorResponse;
      throw new DocumentApiError(payload.error || `เปิดไฟล์ไม่สำเร็จ (HTTP ${response.status})`, response.status);
    }
    return URL.createObjectURL(await response.blob());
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
