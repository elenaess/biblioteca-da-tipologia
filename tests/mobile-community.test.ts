import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { resolveCommunityAvatars } from "../apps/mobile/src/community/avatars.ts";

test("native community uses custom photos and deduplicated batch signing",async()=>{
  const old="https://google.example/avatar";
  const path="person/profile.webp";
  const rows=await resolveCommunityAvatars([{avatar_url:old,avatar_path:path},{avatar_url:old,avatar_path:path},{avatar_url:old,avatar_path:null}],async paths=>{
    assert.deepEqual(paths,[path]);return [{path,signedUrl:"https://storage.example/photo?token=s",error:null}];
  });
  assert.match(rows[0].avatar_url!,/storage\.example/);
  assert.equal(rows[0].avatar_url,rows[1].avatar_url);
  assert.equal(rows[2].avatar_url,old);
  const failed=await resolveCommunityAvatars([{avatar_url:old,avatar_path:path}],async()=>{throw Error("offline")});
  assert.equal(failed[0].avatar_url,null);
});
test("community stays native, paginated and supports the same public profile and moderation infrastructure",()=>{
  const app=fs.readFileSync("apps/mobile/App.tsx","utf8");
  const pane=fs.readFileSync("apps/mobile/src/community/CommunityPane.tsx","utf8");
  const api=fs.readFileSync("apps/mobile/src/community/api.ts","utf8");
  assert.match(app,/id: "community", label: c\("title"\)/);
  assert.match(app,/<CommunityPane/);
  assert.doesNotMatch(pane,/WebView|openBrowserAsync/);
  assert.match(pane,/FlatList/);
  assert.match(pane,/onEndReached/);
  assert.match(pane,/useNativeDriver:true/);
  for(const method of ["publishPost","toggleLike","vote","getReplies","addReply","toggleFollow","reportPost","getNotifications","getReports","saveProfile","deleteProfile"]) assert.ok(pane.includes("api."+method),method);
  assert.match(api,/community_feed_page/);
  assert.match(api,/avatar_path/);
  assert.match(api,/createSignedUrls/);
  assert.match(app,/reloadPublicProfile/);
  assert.match(pane,/comunidade\/post/);
});
