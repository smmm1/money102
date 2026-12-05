import type { Entry } from "./WindowsExplorer"

export const CLOUD_SESSION_KEY = "money102-cloud-session-v1"
const API_BASE = ((import.meta as any).env?.VITE_CLOUDFLARE_API_URL || "https://money102-api.s2mtha16.workers.dev").replace(/\/$/, "")

export type CloudFile = Entry & { mimeType?: string }

export function getCloudSessionToken() {
  try { return localStorage.getItem(CLOUD_SESSION_KEY) || "" } catch { return "" }
}

async function request(path: string, init: RequestInit = {}) {
  const token = getCloudSessionToken()
  if (!token) throw new Error("กรุณาเข้าสู่ระบบก่อนใช้งานคลังไฟล์")
  const headers = new Headers(init.headers)
  headers.set("Authorization", "Bearer " + token)
  const response = await fetch(API_BASE + path, { ...init, headers, cache: "no-store" })
  if (!response.ok) {
    let message = "ไม่สามารถเชื่อมต่อคลังไฟล์ได้"
    try { message = (await response.json()).error || message } catch {}
    if (response.status === 401) {
      localStorage.removeItem(CLOUD_SESSION_KEY)
      window.dispatchEvent(new Event("money102-session-expired"))
    }
    throw new Error(message)
  }
  return response
}

export async function listCloudFiles(): Promise<CloudFile[]> {
  const response = await request("/api/files")
  const data = await response.json()
  return Array.isArray(data.files) ? data.files : []
}

export async function createCloudFolder(entry: Pick<Entry, "id" | "name" | "parentId">) {
  const response = await request("/api/files", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: entry.id, name: entry.name, parentId: entry.parentId, kind: "folder" }),
  })
  return (await response.json()).file as CloudFile
}

export async function uploadCloudFile(entry: Entry, file: File) {
  const form = new FormData()
  form.set("id", entry.id)
  form.set("parentId", entry.parentId || "")
  form.set("file", file, entry.name)
  const response = await request("/api/files/upload", { method: "POST", body: form })
  return (await response.json()).file as CloudFile
}

export async function downloadCloudFile(id: string, name: string) {
  const response = await request("/api/files/" + encodeURIComponent(id) + "/content")
  const blob = await response.blob()
  return new File([blob], name, { type: blob.type || "application/octet-stream", lastModified: Date.now() })
}

export async function replaceCloudFile(entry: Entry, file: File) {
  const response = await request("/api/files/" + encodeURIComponent(entry.id) + "/content", {
    method: "PUT",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  })
  return (await response.json()).file as CloudFile
}

export async function updateCloudFile(entry: Entry) {
  const response = await request("/api/files/" + encodeURIComponent(entry.id), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: entry.name, parentId: entry.parentId, deleted: entry.deleted }),
  })
  return (await response.json()).file as CloudFile
}

export async function deleteCloudFile(id: string) {
  await request("/api/files/" + encodeURIComponent(id), { method: "DELETE" })
}

export async function signInToCloud(email: string, password: string) {
  const response = await fetch(API_BASE + "/api/auth/signin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
    cache: "no-store",
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok || typeof data.token !== "string") throw new Error(data.error || "เข้าสู่ระบบไม่สำเร็จ")
  localStorage.setItem(CLOUD_SESSION_KEY, data.token)
  return data.user as { id: string; email: string }
}

export async function validateCloudSession(token = getCloudSessionToken()) {
  if (!token) return null
  const response = await fetch(API_BASE + "/api/auth/me", {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store",
  })
  if (!response.ok) return null
  const data = await response.json()
  return data.user as { id: string; email: string } | null
}

export async function signOutOfCloud() {
  const token = getCloudSessionToken()
  if (token) {
    await fetch(API_BASE + "/api/auth/logout", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
    }).catch(() => undefined)
  }
  localStorage.removeItem(CLOUD_SESSION_KEY)
}
