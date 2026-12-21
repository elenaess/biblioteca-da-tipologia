import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const account = fs.readFileSync("apps/web/src/pages/Account.tsx", "utf8");
const styles = fs.readFileSync("apps/web/src/styles.css", "utf8");
const localeCss = fs.readFileSync("apps/web/src/i18n/i18n.css", "utf8");

test("web account mirrors the app-style profile hierarchy", () => {
  assert.match(account, /className="account-profile-card"/);
  assert.match(account, /className="account-avatar-wrap"/);
  assert.match(account, /className="account-photo-edit"/);
  assert.match(account, /<Pencil size=\{16\}/);
  assert.match(account, /className="account-name-editor"/);
  assert.match(account, /className="account-name-confirm"/);
  assert.match(account, /<Check size=\{20\}/);
  assert.doesNotMatch(account, /<Camera\b/);
  assert.doesNotMatch(account, /className="avatar-upload"/);
});

test("web account keeps its existing behavior hooks", () => {
  assert.match(account, /repository\.uploadAvatar/);
  assert.match(account, /repository\?\.saveProfile/);
  assert.match(account, /canManage\(role\)/);
  assert.match(account, /onClick=\{\(\) => \{ suppressGoogleOneTap\(\); void logout\(\); \}\}/);
  assert.match(account, /<LocaleFlags \/>/);
});

test("web account has dedicated desktop and mobile app-style layout rules", () => {
  assert.match(styles, /BDT_ACCOUNT_APP_STYLE_V1/);
  assert.match(styles, /\.account-profile-card\s*\{/);
  assert.match(styles, /\.account-photo-edit\s*\{/);
  assert.match(styles, /\.account-name-editor\s*\{/);
  assert.match(styles, /@media \(max-width: 620px\)/);
  assert.match(localeCss, /BDT_ACCOUNT_LOCALE_APP_STYLE_V1/);
  assert.match(localeCss, /\.account-page \.locale-options/);
  assert.match(localeCss, /\.account-page \.locale-flag/);
});

test("desktop account aligns its heading and cards to the main content edge", () => {
  assert.match(styles, /@media \(min-width: 621px\) \{\s*\.account-page\.account-page-appstyle \{\s*margin: 0;/);
  assert.match(styles, /\.account-page-appstyle > \.account-profile-card,\s*\.account-page\.account-page-appstyle \.locale-picker \{\s*margin-inline: 0;/);
});

test("desktop account cards fill a broad aligned column without stretching account controls", () => {
  const desktop = styles.slice(styles.indexOf("/* Desktop account starts"));
  assert.match(desktop, /\.account-page\.account-page-appstyle \{[^}]*width: 100%;[^}]*max-width: 1040px;/);
  assert.match(desktop, /\.account-page\.account-page-appstyle \.locale-picker \{[^}]*width: 100%;[^}]*max-width: none;/);
  assert.match(desktop, /\.account-page-appstyle \.account-admin-button \{[^}]*max-width: 620px;/);
});

test("language selector uses the site's menu instead of a native WebKit select", () => {
  const picker = fs.readFileSync("apps/web/src/i18n/LocaleFlags.tsx", "utf8");
  assert.doesNotMatch(picker, /<select\b/);
  assert.match(picker, /aria-expanded=\{open\}/);
  assert.doesNotMatch(picker,/locale-select-wrap/);
  assert.match(picker,/onPointerDown=\{suppressTouchFocus\}/);
  assert.match(localeCss,/\.locale-picker,\s*\.locale-picker \*,\s*\.locale-dialog,\s*\.locale-dialog \*\s*\{[^}]*-webkit-tap-highlight-color:rgba\(0,0,0,0\) !important/);
  assert.match(localeCss, /\.account-page \.locale-select,\.locale-dialog \.locale-menu-option\s*\{[^}]*-webkit-tap-highlight-color:transparent/);
});

test("Serafina composer focus applies to every translated placeholder", () => {
  const serafina = fs.readFileSync("apps/web/src/serafina.css", "utf8");
  assert.doesNotMatch(serafina, /textarea\[placeholder=/);
  assert.match(serafina, /\.serafina \.sf-composer textarea:focus-visible\s*\{[^}]*outline: none !important/);
  assert.match(serafina, /\.serafina \.sf-composer:focus-within\s*\{[^}]*border-color:/);
});
