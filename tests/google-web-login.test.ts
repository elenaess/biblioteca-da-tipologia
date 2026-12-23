import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  createGoogleNonce,
  hashGoogleNonce,
  resolveGoogleWebClientId,
} from "../apps/web/src/google-identity";

test("Google web client id is normalized", () => {
  assert.equal(
    resolveGoogleWebClientId("  123.apps.googleusercontent.com  "),
    "123.apps.googleusercontent.com",
  );
  assert.equal(resolveGoogleWebClientId(""), "");
  assert.equal(resolveGoogleWebClientId(undefined), "");
});

test("Google nonce is strong-looking and fresh", () => {
  const first = createGoogleNonce();
  const second = createGoogleNonce();
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.match(second, /^[a-f0-9]{64}$/);
  assert.notEqual(first, second);
});

test("Google receives SHA-256 nonce while Supabase keeps the raw nonce", async () => {
  assert.equal(
    await hashGoogleNonce("nonce-test"),
    "272e7733cf2cf0366831fb61101a4e2911a47e5856f8b8051b576b9cc5f1e371",
  );

  const helper = fs.readFileSync("apps/web/src/google-identity.ts", "utf8");
  assert.match(helper, /const hashedNonce = await hashGoogleNonce\(nonce\)/);
  assert.match(helper, /nonce: hashedNonce/);
  assert.match(helper, /resolve\(\{ token: result\.token, nonce \}\)/);
});

test("credential rejection does not silently fall back to redirect OAuth", () => {
  const context = fs.readFileSync("apps/web/src/context.tsx", "utf8");

  assert.match(context, /let googleCredential:/);
  assert.match(context, /googleCredential = await getGoogleIdToken/);
  assert.match(
    context,
    /if \(googleCredential\) \{[\s\S]*?signInWithIdToken[\s\S]*?if \(error\) \{[\s\S]*?notice\(locale !== "pt" \? t\("auth\.loginFailed"\) : error\.message\);[\s\S]*?return;[\s\S]*?\}/,
  );

  const legacyStart = context.indexOf("const googleWebClientId", context.indexOf("async function login()"));
  assert.ok(legacyStart >= 0);
  const legacy = context.slice(legacyStart, context.indexOf("async function logout()", legacyStart));
  const idTokenPosition = legacy.indexOf("signInWithIdToken");
  const oauthPosition = legacy.indexOf("signInWithOAuth");
  assert.ok(idTokenPosition >= 0);
  assert.ok(oauthPosition > idTokenPosition);
});

test("web login still preserves OAuth fallback when GIS itself is unavailable", () => {
  const context = fs.readFileSync("apps/web/src/context.tsx", "utf8");
  assert.match(context, /signInWithOAuth/);
  assert.match(context, /Google Identity Services unavailable; using OAuth fallback/);
});

test("Firebase migration uses its own OAuth path, never falls through to legacy Google credentials", () => {
  const context = fs.readFileSync("apps/web/src/context.tsx", "utf8");
  const start = context.indexOf("async function login()");
  const end = context.indexOf("const googleWebClientId", start);
  assert.ok(start >= 0 && end > start);
  const migration = context.slice(start, end);
  assert.match(migration, /if \(migrationPreview\) \{\s*const \{ error \} = await client\.auth\.signInWithOAuth\(\{provider:"google"\}\);\s*if\(error\)notice\(error\.message\);\s*return;\s*\}/);
  assert.doesNotMatch(migration, /getGoogleIdToken|signInWithIdToken/);
});
