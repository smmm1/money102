import test from "node:test";
import assert from "node:assert/strict";
import { File } from "node:buffer";
import { handleDocumentRequest } from "../worker/documents.js";

const credentials = {
  B2_KEY_ID: "test-key-id",
  B2_APPLICATION_KEY: "test-application-key",
  B2_BUCKET_NAME: "backupmilky-test-bucket",
  B2_ENDPOINT: "https://s3.us-west-004.backblazeb2.com",
  B2_REGION: "us-west-004",
};

class MockStatement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  async run() {
    if (this.sql.includes("INSERT INTO documents")) {
      if (this.db.failMetadata) throw new Error("simulated D1 metadata outage");
      const [id, ownerId, name, originalName, kind, mimeType, size, digest, key, createdAt, updatedAt] = this.values;
      this.db.document = {
        id, owner_id: ownerId, name, original_name: originalName, kind, mime_type: mimeType,
        size_bytes: size, sha256: digest, storage_key: key, pinned: 0,
        created_at: createdAt, updated_at: updatedAt, deleted_at: null, purge_at: null,
      };
    }
    return { success: true };
  }
  async first() {
    if (this.sql.includes("INSERT INTO document_upload_limits")) return { attempts: 1 };
    if (this.sql.includes("SELECT id FROM documents WHERE owner_id")) return null;
    if (this.sql.includes("SELECT documents.*,NULL AS folder_id FROM documents")) return this.db.document;
    return null;
  }
  async all() { return { results: [] }; }
}

function mockDb(options = {}) {
  return {
    failMetadata: Boolean(options.failMetadata),
    document: null,
    prepare(sql) { return new MockStatement(this, sql); },
    async batch() { return { success: true }; },
  };
}

function createB2FetchMock(calls) {
  return async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const method = init.method || "GET";
    calls.push({ url: url.toString(), method, headers: init.headers || {} });

    if (url.hostname === "api.backblazeb2.com" && url.pathname.includes("b2_authorize_account")) {
      return new Response(JSON.stringify({
        authorizationToken: "mock-b2-auth-token",
        apiUrl: "https://api.backblazeb2.com",
        apiInfo: {
          storageApi: {
            allowed: {
              buckets: [{ name: credentials.B2_BUCKET_NAME, id: "mock-bucket-id" }],
              capabilities: ["listFiles", "readFiles", "writeFiles", "deleteFiles"],
            },
            s3ApiUrl: credentials.B2_ENDPOINT,
          },
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    if (url.hostname === "s3.us-west-004.backblazeb2.com" && method === "PUT") {
      const authorization = new Headers(init.headers).get("Authorization") || "";
      assert.match(authorization, /^AWS4-HMAC-SHA256 Credential=test-key-id\//);
      return new Response(null, { status: 200 });
    }

    if (url.pathname.endsWith("/b2api/v4/b2_list_file_versions")) {
      const key = url.searchParams.get("startFileName");
      return new Response(JSON.stringify({
        files: [{ fileName: key, fileId: "mock-version-id", action: "upload" }],
        nextFileName: null,
        nextFileId: null,
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname.endsWith("/b2api/v4/b2_delete_file_version")) {
      return new Response(JSON.stringify({ fileName: "private/test", fileId: "mock-version-id" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    throw new Error("Unexpected mocked B2 request: " + method + " " + url.toString());
  };
}

function uploadRequest() {
  const form = new FormData();
  form.set("file", new File(["%PDF-1.7\nmock PDF payload"], "sample.pdf", { type: "application/pdf" }));
  form.set("name", "sample.pdf");
  return new Request("https://worker.test/api/documents", { method: "POST", body: form });
}

test("B2 upload transaction commits metadata and cleans up an orphan if D1 fails", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = createB2FetchMock(calls);
  try {
    const successfulDb = mockDb();
    const success = await handleDocumentRequest(uploadRequest(), { ...credentials, DB: successfulDb }, { id: "test-user", email: "test@example.com" });
    const successPayload = await success.json();
    assert.equal(success.status, 201);
    assert.equal(successPayload.document.name, "sample.pdf");
    assert.equal(successPayload.document.kind, "PDF");
    assert.equal(successfulDb.document.owner_id, "test-user");
    assert.ok(successfulDb.document.storage_key.startsWith("private/test-user/"));
    assert.equal(calls.filter(call => call.method === "PUT").length, 1);
    assert.equal(calls.some(call => call.url.includes("b2_authorize_account")), true);

    const callsBeforeFailure = calls.length;
    const failedDb = mockDb({ failMetadata: true });
    const failure = await handleDocumentRequest(uploadRequest(), { ...credentials, DB: failedDb }, { id: "test-user", email: "test@example.com" });
    const failurePayload = await failure.json();
    const cleanupCalls = calls.slice(callsBeforeFailure);
    assert.equal(failure.status, 503);
    assert.equal(failurePayload.code, "DOCUMENT_METADATA_FAILED");
    assert.equal(cleanupCalls.filter(call => call.method === "PUT").length, 1);
    assert.equal(cleanupCalls.some(call => call.url.includes("/b2api/v4/b2_list_file_versions")), true);
    assert.equal(cleanupCalls.some(call => call.url.includes("/b2api/v4/b2_delete_file_version")), true);
    assert.equal(failedDb.document, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("B2 helpers surface upload/download/delete failures and treat missing objects as absent", async () => {
  const { putStoredObject, getStoredObject, deleteStoredObject } = await import("../worker/documents.js");
  const originalFetch = globalThis.fetch;
  let mode = "upload-failure";
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    const method = init.method || "GET";
    calls.push({ url: url.toString(), method });

    if (url.hostname === "api.backblazeb2.com" && url.pathname.includes("b2_authorize_account")) {
      return new Response(JSON.stringify({
        authorizationToken: "mock-b2-auth-token",
        apiUrl: "https://api.backblazeb2.com",
        apiInfo: { storageApi: { allowed: {
          buckets: [{ name: credentials.B2_BUCKET_NAME, id: "mock-bucket-id" }],
          capabilities: ["listFiles", "readFiles", "writeFiles", "deleteFiles"],
        }, s3ApiUrl: credentials.B2_ENDPOINT } },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    if (url.hostname === "s3.us-west-004.backblazeb2.com") {
      if (method === "PUT" && mode === "upload-failure") {
        return new Response("<Error><Code>ServiceUnavailable</Code><Message>temporary outage</Message></Error>", { status: 503 });
      }
      if (method === "GET" && mode === "missing") return new Response("not found", { status: 404 });
      if (method === "GET" && mode === "download-failure") {
        return new Response("<Error><Code>AccessDenied</Code><Message>denied</Message></Error>", { status: 403 });
      }
    }

    if (url.pathname.endsWith("/b2api/v4/b2_list_file_versions")) {
      if (mode === "list-failure") {
        return new Response(JSON.stringify({ code: "service_unavailable", message: "temporary outage" }), {
          status: 503, headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({
        files: [{ fileName: "private/test-object", fileId: "mock-version-id", action: "upload" }],
        nextFileName: null, nextFileId: null,
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname.endsWith("/b2api/v4/b2_delete_file_version")) {
      if (mode === "delete-failure") {
        return new Response(JSON.stringify({ code: "service_unavailable", message: "temporary outage" }), {
          status: 503, headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ fileName: "private/test-object", fileId: "mock-version-id" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }

    throw new Error("Unexpected mocked B2 request: " + method + " " + url.toString());
  };

  try {
    await assert.rejects(
      putStoredObject(credentials, "private/test-upload", new TextEncoder().encode("payload")),
      /upload failed \(503\).*ServiceUnavailable/,
    );

    mode = "missing";
    assert.equal(await getStoredObject(credentials, "private/missing"), null);

    mode = "download-failure";
    await assert.rejects(getStoredObject(credentials, "private/denied"), /download failed \(403\).*AccessDenied/);

    mode = "list-failure";
    await assert.rejects(deleteStoredObject(credentials, "private/test-object"), /b2_list_file_versions failed \(503\)/);

    mode = "delete-failure";
    await assert.rejects(deleteStoredObject(credentials, "private/test-object"), /b2_delete_file_version failed \(503\)/);

    assert.equal(calls.some(call => call.method === "PUT"), true);
    assert.equal(calls.some(call => call.method === "GET" && call.url.includes("private%2Fmissing") === false), true);
    assert.equal(calls.some(call => call.url.includes("/b2api/v4/b2_list_file_versions")), true);
    assert.equal(calls.some(call => call.url.includes("/b2api/v4/b2_delete_file_version")), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("B2 range reads sign and forward the requested byte range", async () => {
  const { getStoredObject } = await import("../worker/documents.js");
  const originalFetch = globalThis.fetch;
  let receivedRange = "";
  let authorization = "";
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    assert.equal(url.hostname, "s3.us-west-004.backblazeb2.com");
    receivedRange = new Headers(init.headers).get("Range") || "";
    authorization = new Headers(init.headers).get("Authorization") || "";
    return new Response("first", {
      status: 206,
      headers: {
        "Content-Length": "5",
        "Content-Range": "bytes 0-4/100",
        "Accept-Ranges": "bytes",
      },
    });
  };

  try {
    const object = await getStoredObject(credentials, "private/test-user/range.pdf", "bytes=0-4");
    assert.equal(receivedRange, "bytes=0-4");
    assert.match(authorization, /SignedHeaders=host;range;x-amz-content-sha256;x-amz-date/);
    assert.equal(object.status, 206);
    assert.equal(object.contentRange, "bytes 0-4/100");
    assert.equal(object.size, 5);
    assert.equal(await new Response(object.body).text(), "first");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("document content route streams authorized byte ranges with CORS metadata", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    calls.push({ headers: new Headers(init.headers), method: init.method || "GET" });
    return new Response("first", {
      status: 206,
      headers: {
        "Content-Length": "5",
        "Content-Range": "bytes 0-4/100",
        "Accept-Ranges": "bytes",
      },
    });
  };

  try {
    const db = {
      document: {
      id: "11111111-1111-4111-8111-111111111111",
      owner_id: "test-user",
      name: "private.pdf",
      original_name: "private.pdf",
      kind: "PDF",
      mime_type: "application/pdf",
      size_bytes: 100,
      sha256: "test",
      storage_key: "private/test-user/private.pdf",
      pinned: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
      purge_at: null,
      },
      prepare() {
        return {
          bind() { return this; },
          async run() { return { success: true }; },
          async first() { return db.document; },
        };
      },
    };
    const request = new Request("https://worker.test/api/documents/11111111-1111-4111-8111-111111111111/content", {
      headers: {
        Origin: "https://app.test",
        Range: "bytes=0-4",
      },
    });
    const response = await handleDocumentRequest(
      request,
      { ...credentials, APP_ORIGIN: "https://app.test", DB: db },
      { id: "test-user", email: "test@example.com" },
    );
    assert.equal(response.status, 206, await response.clone().text());
    assert.equal(response.headers.get("Content-Range"), "bytes 0-4/100");
    assert.equal(response.headers.get("Accept-Ranges"), "bytes");
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://app.test");
    assert.match(response.headers.get("Access-Control-Expose-Headers") || "", /Content-Range/);
    assert.equal(calls[0].headers.get("Range"), "bytes=0-4");
    assert.equal(await response.text(), "first");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("expired document metadata is retained when B2 deletion fails and purged after success", async () => {
  const { purgeExpiredDocuments } = await import("../worker/documents.js");
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  let failDelete = true;
  const deletedMetadata = [];
  const expiredRow = {
    id: "expired-doc",
    owner_id: "test-user",
    storage_key: "private/test-user/expired-doc",
  };

  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    if (url.hostname === "api.backblazeb2.com" && url.pathname.includes("b2_authorize_account")) {
      return new Response(JSON.stringify({
        authorizationToken: "mock-b2-auth-token",
        apiUrl: "https://api.backblazeb2.com",
        apiInfo: { storageApi: { allowed: {
          buckets: [{ name: credentials.B2_BUCKET_NAME, id: "mock-bucket-id" }],
          capabilities: ["listFiles", "readFiles", "writeFiles", "deleteFiles"],
        }, s3ApiUrl: credentials.B2_ENDPOINT } },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.pathname.endsWith("/b2api/v4/b2_list_file_versions")) {
      return new Response(JSON.stringify({
        files: [{ fileName: expiredRow.storage_key, fileId: "expired-version", action: "upload" }],
        nextFileName: null, nextFileId: null,
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (url.pathname.endsWith("/b2api/v4/b2_delete_file_version")) {
      if (failDelete) {
        return new Response(JSON.stringify({ code: "service_unavailable", message: "temporary outage" }), {
          status: 503, headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ fileName: expiredRow.storage_key, fileId: "expired-version" }), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }
    throw new Error("Unexpected mocked B2 request: " + url.toString());
  };

  const db = {
    prepare(sql) {
      return {
        bind() { return this; },
        async run() {
          if (sql.includes("DELETE FROM documents")) deletedMetadata.push(expiredRow.id);
          return { success: true };
        },
        async all() { return { results: sql.includes("document_permanent_delete_queue") ? [] : [expiredRow] }; },
      };
    },
  };

  try {
    console.error = () => {};
    const failed = await purgeExpiredDocuments({ ...credentials, DB: db });
    assert.equal(failed.purged, 0);
    assert.deepEqual(deletedMetadata, []);

    failDelete = false;
    const succeeded = await purgeExpiredDocuments({ ...credentials, DB: db });
    assert.equal(succeeded.purged, 1);
    assert.deepEqual(deletedMetadata, [expiredRow.id]);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }
});
