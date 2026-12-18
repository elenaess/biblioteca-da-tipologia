/** Shared Android typography and surface palette, independent from the website. */
export const palette = {
  background: "#f8f6f1",
  surface: "#fffdf9",
  ink: "#302b26",
  muted: "#71665b",
  accent: "#914732",
  border: "#e5ded3",
  selected: "#efe1d5",
  placeholder: "#ede8df",
  white: "#ffffff",
} as const;
export const typography = {
  family: "OpenSans",
  screenTitle: { fontSize: 21, fontWeight: "700" as const, lineHeight: 29 },
  title: { fontSize: 23, fontWeight: "700" as const, lineHeight: 31 },
  section: { fontSize: 17, fontWeight: "600" as const, lineHeight: 24 },
  body: { fontSize: 15, lineHeight: 23 },
  meta: { fontSize: 12, lineHeight: 18 },
};
export const metrics = { gutter: 16, gap: 12, radius: 10, touch: 48, toolbar: 56 } as const;
