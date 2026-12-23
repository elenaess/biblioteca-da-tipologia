export const portraitRatio = 2 / 3;
export function fitCover(slotWidth: number, imageRatio: number) {
  if (!(slotWidth > 0) || !Number.isFinite(slotWidth)) return null;
  const ratio = imageRatio > 0 && Number.isFinite(imageRatio) ? imageRatio : portraitRatio;
  const width = Math.min(slotWidth, (slotWidth / portraitRatio) * ratio);
  return { width, height: width / ratio };
}
