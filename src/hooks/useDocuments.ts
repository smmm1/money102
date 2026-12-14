import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DocumentApi,
  DocumentApiError,
  type DocumentRecord,
  type StorageUsage,
} from "../lib/document-api";

export type DocumentState = {
  active: DocumentRecord[];
  folders: import("../lib/document-api").FolderRecord[];
  stats: import("../lib/document-api").DocumentStats;
  storageUsage: StorageUsage | null;
  storageError: string | null;
  refreshStorage: () => Promise<void>;
  trash: DocumentRecord[];
  loading: boolean;
  busy: boolean;
  error: string | null;
  clearError: () => void;
  refresh: () => Promise<void>;
  upload: (file: File, name?: string, onProgress?: (percent: number) => void, folderId?: string | null) => Promise<DocumentRecord>;
  rename: (id: string, name: string) => Promise<void>;
  setPinned: (id: string, pinned: boolean) => Promise<void>;
  createFolder: (input: { name: string; color: string; icon: string }) => Promise<void>;
  updateFolder: (id: string, input: { name?: string; color?: string; icon?: string }) => Promise<void>;
  deleteFolder: (id: string) => Promise<void>;
  moveToFolder: (id: string, folderId: string | null) => Promise<void>;
  getOrder: () => Promise<string[]>;
  saveOrder: (order: string[]) => Promise<string[]>;
  moveToTrash: (id: string) => Promise<void>;
  restore: (id: string) => Promise<void>;
  deletePermanently: (id: string) => Promise<void>;
  openContent: (id: string) => Promise<string>;
  openContentBlob: (id: string) => Promise<Blob>;
  openContentStream: (id: string) => { url: string; headers: Record<string, string> };
};

function messageOf(error: unknown): string {
  if (error instanceof DocumentApiError) return error.message;
  return error instanceof Error ? error.message : "เกิดข้อผิดพลาด กรุณาลองใหม่";
}

export function useDocuments(baseUrl: string, token: string): DocumentState {
  const api = useMemo(
    () => (baseUrl && token ? new DocumentApi({ baseUrl, token }) : null),
    [baseUrl, token],
  );
  const [active, setActive] = useState<DocumentRecord[]>([]);
  const [folders, setFolders] = useState<import("../lib/document-api").FolderRecord[]>([]);
  const [stats, setStats] = useState<import("../lib/document-api").DocumentStats>({ total: 0, pinned: 0, recent: 0, trash: 0, extensions: [], trashExtensions: [] });
  const [trash, setTrash] = useState<DocumentRecord[]>([]);
  const [storageUsage, setStorageUsage] = useState<StorageUsage | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(api));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshStorage = useCallback(async () => {
    if (!api) {
      setStorageUsage(null);
      setStorageError("ยังไม่ได้เชื่อมต่อ Backblaze B2");
      return;
    }
    try {
      const nextUsage = await api.getStorageUsage();
      setStorageUsage(nextUsage);
      setStorageError(null);
    } catch (cause) {
      setStorageError(messageOf(cause));
    }
  }, [api]);

  const refresh = useCallback(async () => {
    if (!api) {
      setActive([]);
      setFolders([]);
      setStats({ total: 0, pinned: 0, recent: 0, trash: 0, extensions: [], trashExtensions: [] });
      setTrash([]);
      setStorageUsage(null);
      setStorageError("ยังไม่ได้เชื่อมต่อ Backblaze B2");
      setLoading(false);
      setError("ยังไม่ได้เชื่อมต่อบัญชีและ Document API");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [nextActive, nextTrash, nextFolders, nextStats] = await Promise.all([api.list({ limit: 500 }), api.list({ trash: true, limit: 500 }), api.listFolders(), api.getStats()]);
      setActive(nextActive);
      setTrash(nextTrash);
      setFolders(nextFolders);
      setStats(nextStats);
      // Keep document navigation responsive; B2 usage can finish independently.
      void refreshStorage();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  }, [api, refreshStorage]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!api) return;
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshStorage();
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshStorage();
    }, 60_000);
    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("online", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("online", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [api, refreshStorage]);

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await refresh();
    } catch (cause) {
      setError(messageOf(cause));
      throw cause;
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  const upload = useCallback(async (file: File, name?: string, onProgress?: (percent: number) => void, folderId?: string | null) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    setBusy(true);
    setError(null);
    try {
      let created = await api.upload(file, name, onProgress);
      // The upload endpoint does not accept a folder, so file the new document into the open folder right after.
      if (folderId) created = await api.moveToFolder(created.id, folderId);
      setActive((current) => [created, ...current]);
      await refreshStorage();
      return created;
    } catch (cause) {
      setError(messageOf(cause));
      throw cause;
    } finally {
      setBusy(false);
    }
  }, [api, refreshStorage]);

  const rename = useCallback(async (id: string, name: string) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    await run(async () => {
      const updated = await api.rename(id, name);
      setActive((current) => current.map((item) => item.id === id ? updated : item));
    });
  }, [api, run]);

  const setPinned = useCallback(async (id: string, pinned: boolean) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    await run(async () => {
      const updated = await api.setPinned(id, pinned);
      setActive((current) => current.map((item) => item.id === id ? updated : item));
    });
  }, [api, run]);


  const createFolder = useCallback(async (input: { name: string; color: string; icon: string }) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    await run(async () => { const folder = await api.createFolder(input); setFolders(current => [...current, folder].sort((a,b)=>a.name.localeCompare(b.name,"th"))); });
  }, [api, run]);

  const updateFolder = useCallback(async (id: string, input: { name?: string; color?: string; icon?: string }) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    await run(async () => { const folder = await api.updateFolder(id,input); setFolders(current=>current.map(item=>item.id===id?folder:item)); });
  }, [api, run]);

  const deleteFolder = useCallback(async (id: string) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    await run(async () => { await api.deleteFolder(id); setFolders(current=>current.filter(item=>item.id!==id)); setActive(current=>current.map(item=>item.folderId===id?{...item,folderId:null}:item)); });
  }, [api, run]);

  const moveToFolder = useCallback(async (id: string, folderId: string | null) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    await run(async () => {
      const updated=await api.moveToFolder(id,folderId);
      setActive(current=>current.map(item=>item.id===id?updated:item));
      const counts=await api.listFolders(); setFolders(counts);
    });
  }, [api, run]);

  const moveToTrash = useCallback(async (id: string) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    await run(async () => {
      await api.moveToTrash(id);
      const moved = active.find((item) => item.id === id);
      setActive((current) => current.filter((item) => item.id !== id));
      if (moved) setTrash((current) => [{ ...moved, deletedAt: new Date().toISOString() }, ...current]);
    });
  }, [api, active, run]);

  const restore = useCallback(async (id: string) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    await run(async () => {
      await api.restore(id);
      const restored = trash.find((item) => item.id === id);
      setTrash((current) => current.filter((item) => item.id !== id));
      if (restored) setActive((current) => [{ ...restored, deletedAt: null, purgeAt: null }, ...current]);
    });
  }, [api, trash, run]);

  const deletePermanently = useCallback(async (id: string) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    await run(async () => {
      await api.deletePermanently(id);
      setTrash((current) => current.filter((item) => item.id !== id));
    });
  }, [api, run]);

  const openContent = useCallback(async (id: string) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    try {
      return await api.contentUrl(id);
    } catch (cause) {
      setError(messageOf(cause));
      throw cause;
    }
  }, [api]);

  const openContentStream = useCallback((id: string) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    return api.contentStream(id);
  }, [api]);

  const openContentBlob = useCallback(async (id: string) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    try {
      return await api.contentBlob(id);
    } catch (cause) {
      setError(messageOf(cause));
      throw cause;
    }
  }, [api]);

  const getOrder = useCallback(async () => {
    if (!api) return [];
    return api.getOrder();
  }, [api]);

  const saveOrder = useCallback(async (order: string[]) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    return api.saveOrder(order);
  }, [api]);

  const clearError = useCallback(() => setError(null), []);

  return {
    active,
    folders,
    clearError,
    getOrder,
    saveOrder,
    stats,
    storageUsage,
    storageError,
    refreshStorage,
    trash,
    loading,
    busy,
    error,
    refresh,
    upload,
    rename,
    setPinned,
    createFolder,
    updateFolder,
    deleteFolder,
    moveToFolder,
    moveToTrash,
    restore,
    deletePermanently,
    openContent,
    openContentBlob,
    openContentStream,
  };
}
