import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { resolveCommunityAvatars } from "../apps/web/src/community/avatars";

test("Community uses uploaded profile photos instead of Google avatars, signing each path once", async () => {
  const old = "https://google.example/old";
  const path = "user/profile.png";
  const accounts = [
    { id: "1", avatar_url: old, avatar_path: path },
    { id: "1", avatar_url: old, avatar_path: path },
    { id: "2", avatar_url: old, avatar_path: null },
    { id: "3", avatar_url: old, avatar_path: "different/profile.webp" },
  ];
  const resolved = await resolveCommunityAvatars(accounts, async paths => {
    assert.deepEqual(paths, [path, "different/profile.webp"]);
    return [
      { path, signedUrl: "https://storage.example/sign?token=abc", error: null },
      { path: "different/profile.webp", signedUrl: null, error: "missing" },
    ];
  });
  assert.match(resolved[0].avatar_url!, /^https:\/\/storage\.example\/sign\?token=abc&v=\d+$/);
  assert.equal(resolved[1].avatar_url, resolved[0].avatar_url);
  assert.equal(resolved[2].avatar_url, old);
  assert.equal(resolved[3].avatar_url, null);
  assert.equal(accounts[0].avatar_url, old);
});

test("Storage failure never resurrects a replaced photo", async () => {
  const rows = await resolveCommunityAvatars([{avatar_url:"https://old.example",avatar_path:"a/profile.jpg"}], async () => {throw new Error("offline")});
  assert.equal(rows[0].avatar_url, null);
});

test("Community profile and post styles reuse the library conversation and split action groups", () => {
  const community = fs.readFileSync("apps/web/src/community/Community.tsx", "utf8");
  const css = fs.readFileSync("apps/web/src/community/community.css", "utf8");
  const copy = fs.readFileSync("packages/domain/src/i18n/catalogs.ts", "utf8");
  const account = fs.readFileSync("apps/web/src/pages/Account.tsx", "utf8");
  assert.match(community, /className="section-title"><h2><MessageSquare size=\{20\}\/>\{c\("conversation"\)\}/);
  assert.match(copy, /"community.conversation": "Conversa sobre o post"/);
  assert.match(community, /className="community-actions-left"[\s\S]*<Heart[\s\S]*<MessageCircle[\s\S]*<Link2[\s\S]*className="community-actions-right"[\s\S]*<Flag/);
  assert.doesNotMatch(community, /<footer className="community-post-actions"/);
  assert.match(css, /\.community-actions-right\s*\{[^}]*margin-inline-start:auto/);
  assert.match(account, /publicProfile\?\.id === user\.id/);
  assert.match(community, /<ProfileIdentityEditor\/>/);
  assert.match(community, /repository\.uploadAvatar/);
  assert.match(community, /repository\.saveProfile/);
});
