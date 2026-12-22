// Optimise only new catalogue covers; source files and editorial illustrations are untouched.
const TARGET_BYTES = 320 * 1024;
const ACCEPTED = /^image\/(png|jpeg|webp)$/i;

export function coverUploadDimensions(width: number, height: number) {
  const scale = Math.min(1, 1200 / width, 1800 / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export async function prepareCoverUpload(file: File): Promise<File> {
  // Keep the existing file type/maximum-size validation in Repository.uploadImage.
  if (!ACCEPTED.test(file.type) || file.size <= TARGET_BYTES || file.size > 5 * 1024 * 1024 ||
      typeof createImageBitmap !== "function" || typeof document === "undefined") return file;
  let image: ImageBitmap | undefined;
  try {
    image = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const {width, height} = coverUploadDimensions(image.width, image.height);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(image, 0, 0, width, height);
    let best: Blob | undefined;
    for (const quality of [.86, .76, .66]) {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", quality));
      if (!blob || blob.type !== "image/webp" || !blob.size || blob.size >= file.size) continue;
      if (!best || blob.size < best.size) best = blob;
      if (blob.size <= TARGET_BYTES) break;
    }
    return best ? new File([best], file.name.replace(/\.[^.]+$/, "") + ".webp", {type:"image/webp"}) : file;
  } catch {
    return file;
  } finally {
    image?.close();
  }
}
