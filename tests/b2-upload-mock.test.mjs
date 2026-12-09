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

test("stores a validated upload in mocked B2 and commits matching D1 metadata", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = createB2FetchMock(calls);
  try {
    const db = mockDb();
    const response = await handleDocumentRequest(uploadRequest(), { ...credentials, DB: db }, { id: "test-user", email: "test@example.com" });
    const payload = await response.json();
    assert.equal(response.status, 201);
    assert.equal(payload.document.name, "sample.pdf");
    assert.equal(payload.document.kind, "PDF");
    assert.equal(db.document.owner_id, "test-user");
    assert.ok(db.document.storage_key.startsWith("private/test-user/"));
    assert.equal(calls.filter(call => call.method === "PUT").length, 1);
    assert.equal(calls.some(call => call.url.includes("b2_authorize_account")), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("removes the uploaded B2 object if D1 metadata commit fails", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = createB2FetchMock(calls);
  try {
    const db = mockDb({ failMetadata: true });
    const response = await handleDocumentRequest(uploadRequest(), { ...credentials, DB: db }, { id: "test-user", email: "test@example.com" });
    const payload = await response.json();
    assert.equal(response.status, 503);
    assert.equal(payload.code, "DOCUMENT_METADATA_FAILED");
    assert.equal(calls.filter(call => call.method === "PUT").length, 1);
    assert.equal(calls.some(call => call.url.includes("/b2api/v4/b2_list_file_versions")), true);
    assert.equal(calls.some(call => call.url.includes("/b2api/v4/b2_delete_file_version")), true);
    assert.equal(db.document, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
