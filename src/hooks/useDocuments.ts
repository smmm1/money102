import { useCallback, useEffect, useMemo, useState } from "react";
import {
  DocumentApi,
  DocumentApiError,
  type DocumentRecord,
} from "../lib/document-api";

export type DocumentState = {
  active: DocumentRecord[];
  trash: DocumentRecord[];
  loading: boolean;
  busy: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  upload: (file: File, name?: string) => Promise<DocumentRecord>;
  rename: (id: string, name: string) => Promise<void>;
  setPinned: (id: string, pinned: boolean) => Promise<void>;
  moveToTrash: (id: string) => Promise<void>;
  restore: (id: string) => Promise<void>;
  deletePermanently: (id: string) => Promise<void>;
  openContent: (id: string) => Promise<string>;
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
  const [trash, setTrash] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(Boolean(api));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!api) {
      setActive([]);
      setTrash([]);
      setLoading(false);
      setError("ยังไม่ได้เชื่อมต่อบัญชีและ Document API");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [nextActive, nextTrash] = await Promise.all([
        api.list(),
        api.list({ trash: true }),
      ]);
      setActive(nextActive);
      setTrash(nextTrash);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(messageOf(cause));
      throw cause;
    } finally {
      setBusy(false);
    }
  }, []);

  const upload = useCallback(async (file: File, name?: string) => {
    if (!api) throw new Error("ยังไม่ได้เชื่อมต่อ Document API");
    let created: DocumentRecord | undefined;
    await run(async () => {
      created = await api.upload(file, name);
      setActive((current) => [created!, ...current]);
    });
    return created!;
  }, [api, run]);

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
    let url = "";
    await run(async () => {
      url = await api.contentUrl(id);
    });
    return url;
  }, [api, run]);

  return {
    active,
    trash,
    loading,
    busy,
    error,
    refresh,
    upload,
    rename,
    setPinned,
    moveToTrash,
    restore,
    deletePermanently,
    openContent,
  };
}
