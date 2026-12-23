// Community photos use the existing private profile-photos bucket.
// Sign each distinct uploaded path once per page, never prefer the OAuth photo
// when the user has chosen their own image.
export type AvatarAccount = {
  avatar_url: string | null;
  avatar_path?: string | null;
};
type SignedPhoto = { path: string | null; signedUrl: string | null; error: string | null };

export async function resolveCommunityAvatars<T extends AvatarAccount>(
  accounts: T[],
  sign: (paths: string[]) => Promise<SignedPhoto[]>,
): Promise<T[]> {
  const paths = [...new Set(accounts.flatMap(a => a.avatar_path ? [a.avatar_path] : []))];
  if (!paths.length) return accounts;
  const urls = new Map<string, string>();
  try {
    const version = Date.now();
    for (const photo of await sign(paths)) {
      if (photo.path && photo.signedUrl && !photo.error) {
        // Replacing an image may keep exactly the same storage path.
        urls.set(photo.path, photo.signedUrl + "&v=" + version);
      }
    }
  } catch {
    // Keep the feed usable even if storage is temporarily unavailable.
    // An initial is preferable to displaying a photo the user replaced.
  }
  return accounts.map(a => a.avatar_path
    ? { ...a, avatar_url: urls.get(a.avatar_path) ?? null }
    : a);
}
