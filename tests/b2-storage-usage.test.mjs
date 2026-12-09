import test from "node:test";
import assert from "node:assert/strict";
import { getB2StorageUsage } from "../worker/documents.js";

test("B2 storage usage sums every retained upload version across pages", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const bucketName = "backupmilky-storage-count-regression";
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === "string" ? input : input.url);
    calls.push({ url: url.toString(), method: init.method || "GET" });

    if (url.pathname.endsWith("/b2_authorize_account")) {
      return new Response(JSON.stringify({
        accountId: "test-account",
        authorizationToken: "test-b2-token",
        apiInfo: {
          storageApi: {
            apiUrl: "https://api.backblazeb2.com",
            allowed: {
              buckets: [{ id: "test-bucket-id", name: bucketName }],
              capabilities: ["listFiles", "readFiles", "writeFiles", "deleteFiles"],
            },
          },
        },
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname.endsWith("/b2api/v4/b2_list_file_versions")) {
      if (!url.searchParams.has("startFileName")) {
        return new Response(JSON.stringify({
          files: [
            { action: "upload", contentLength: 100, fileName: "a.jpg", fileId: "v1" },
            { action: "hide", contentLength: 0, fileName: "b.jpg", fileId: "hide1" },
            { action: "upload", contentLength: 200, fileName: "b.jpg", fileId: "v2" },
          ],
          nextFileName: "c.jpg",
          nextFileId: "cursor-v2",
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      assert.equal(url.searchParams.get("startFileName"), "c.jpg");
      assert.equal(url.searchParams.get("startFileId"), "cursor-v2");
      return new Response(JSON.stringify({
        files: [
          { action: "upload", contentLength: 300, fileName: "c.jpg", fileId: "v3" },
          { action: "delete", contentLength: 999, fileName: "d.jpg", fileId: "delete1" },
        ],
        nextFileName: null,
        nextFileId: null,
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    throw new Error("Unexpected B2 request: " + url.toString());
  };

  try {
    const usage = await getB2StorageUsage({
      B2_KEY_ID: "test-key-id",
      B2_APPLICATION_KEY: "test-application-key",
      B2_BUCKET_NAME: bucketName,
      B2_ENDPOINT: "s3.us-east-005.backblazeb2.com",
      B2_REGION: "us-east-005",
    });
    assert.equal(usage.usedBytes, 600);
    assert.equal(usage.fileVersions, 3);
    assert.equal(usage.freeLimitBytes, 10_000_000_000);
    assert.equal(calls.filter((call) => call.url.includes("b2_list_file_versions")).length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
