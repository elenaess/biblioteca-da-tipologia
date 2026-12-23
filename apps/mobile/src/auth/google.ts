import { loginMobile } from "../client";
export function signInWithGoogleNative(){return loginMobile("google");}
export function signInWithGoogleBrowserFallback(){return loginMobile("google");}
export function signInWithBrowser(provider:"google"|"discord"){return loginMobile(provider);}
