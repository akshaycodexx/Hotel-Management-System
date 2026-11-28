import { apiUpload } from "../api/axios";

/**
 * Client-side smart image compressor:
 * Converts heavy camera photos (5MB - 10MB) into lightweight WebP/JPEG (~80KB - 150KB)
 * maintaining crystal-clear retina quality.
 * 100% OFFLINE (HTML5 Canvas).
 */
export async function compressImage(
  file: File,
  maxWidth = 800,
  maxHeight = 800,
  quality = 0.82
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();

    reader.onload = (e) => {
      img.src = e.target?.result as string;
    };
    reader.onerror = (err) => reject(err);

    img.onload = () => {
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
      } else {
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas context is not available"));
        return;
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, width, height);

      // Try WebP first; fallback to JPEG
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            canvas.toBlob(
              (jpegBlob) => {
                if (jpegBlob) resolve(jpegBlob);
                else reject(new Error("Failed to compress image"));
              },
              "image/jpeg",
              quality
            );
          }
        },
        "image/webp",
        quality
      );
    };

    img.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads a compressed menu item photo directly to the local PHP backend.
 * 100% Local / Offline - No internet or cloud required!
 * Returns the local URL (e.g. "/uploads/menu/menu_photo_1732000000.webp").
 */
export async function uploadMenuItemPhoto(
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> {
  // 1. Client-side auto compression (HTML5 Canvas, offline)
  const compressedBlob = await compressImage(file, 800, 800, 0.82);

  // 2. Wrap into FormData
  const ext = compressedBlob.type === "image/webp" ? "webp" : "jpg";
  const filename = `menu_photo_${Date.now()}.${ext}`;
  const formData = new FormData();
  formData.append("image", compressedBlob, filename);

  // 3. Upload to local PHP backend
  const res = await apiUpload<{ url: string; filename?: string }>(
    "/menu/upload-image",
    formData,
    onProgress
  );

  if (res.data?.url) {
    return res.data.url;
  }
  throw new Error(res.message || "Failed to upload image locally");
}
