import createDOMPurify from "dompurify";
import { marked } from "marked";
// Community articles are Markdown. Do not allow active HTML, remote images,
// tracking pixels, styles, embedded content, or javascript URLs.
export function communityMarkdown(markdown: string, suppliedWindow?: Window): string {
  const win = suppliedWindow || (typeof window !== "undefined" ? window : undefined);
  if (!win) return "";
  const purify = createDOMPurify(win as any);
  purify.addHook("afterSanitizeAttributes", (node: any) => {
    if (node.tagName === "A") {
      const href = node.getAttribute("href") || "";
      if (!/^https:\/\//i.test(href)) node.removeAttribute("href");
      node.setAttribute("rel", "noopener noreferrer nofollow ugc");
      node.setAttribute("target", "_blank");
    }
  });
  const html = marked.parse(markdown, { async: false, gfm: true });
  return purify.sanitize(html, {
    ALLOWED_TAGS: ["p","h1","h2","h3","h4","h5","h6","strong","em","s","blockquote","br","hr","ul","ol","li","a","table","thead","tbody","tr","td","th","code","pre"],
    ALLOWED_ATTR: ["href","title"],
  });
}
