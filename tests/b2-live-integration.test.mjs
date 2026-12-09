import test from "node:test";
import assert from "node:assert/strict";
import {
  putStoredObject,
  getStoredObject,
  deleteStoredObject,
} from "../worker/documents.js";

const required = [
  "B2_TEST_KEY_ID",
  "B2_TEST_APPLICATION_KEY",
  "B2_TEST_BUCKET_NAME",
  "B2_TEST_ENDPOINT",
  "B2_TEST_REGION",
];
const missing = required.filter(name => !process.env[name]);
const bucketName = process.env.B2_TEST_BUCKET_NAME || "";

test("real Backblaze B2 test bucket supports upload, download, and delete", {
  skip: missing.length > 0,
}, async () => {
  assert.match(
    bucketName,
    /(?:^|[-_])test(?:$|[-_])/i,
    "Refusing live B2 integration test: B2_TEST_BUCKET_NAME must clearly identify a dedicated test bucket",
  );

  const endpoint = new URL(process.env.B2_TEST_ENDPOINT);
  assert.equal(endpoint.protocol, "https:", "B2 test endpoint must use HTTPS");
  assert.match(endpoint.hostname, /backblazeb2\.com$/i, "B2 test endpoint must be a Backblaze B2 S3 endpoint");

  const env = {
    B2_KEY_ID: process.env.B2_TEST_KEY_ID,
    B2_APPLICATION_KEY: process.env.B2_TEST_APPLICATION_KEY,
    B2_BUCKET_NAME: bucketName,
    B2_ENDPOINT: endpoint.origin,
    B2_REGION: process.env.B2_TEST_REGION,
  };
  const key = "integration-tests/" + crypto.randomUUID() + ".txt";
  const payload = new TextEncoder().encode("Backupmilky B2 integration check " + crypto.randomUUID());
  let uploaded = false;

  try {
    await putStoredObject(env, key, payload, { contentType: "text/plain" });
    uploaded = true;

    const downloaded = await getStoredObject(env, key);
    assert.ok(downloaded, "Uploaded object should be readable");
    const actual = new Uint8Array(await new Response(downloaded.body).arrayBuffer());
    assert.deepEqual(actual, payload, "Downloaded object bytes must match the uploaded payload");

    await deleteStoredObject(env, key);
    uploaded = false;

    assert.equal(await getStoredObject(env, key), null, "Deleted object should no longer be readable");
  } finally {
    if (uploaded) {
      await deleteStoredObject(env, key);
    }
  }
});

if (missing.length > 0) {
  console.log("Skipping live B2 test; missing dedicated test secrets: " + missing.join(", "));
}
