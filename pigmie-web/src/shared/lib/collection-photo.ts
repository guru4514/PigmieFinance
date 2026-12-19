export const ALLOWED_COLLECTION_PHOTO_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export const MAX_COLLECTION_PHOTO_BYTES = 10 * 1024 * 1024;

const ALLOWED_TYPE_SET = new Set<string>(ALLOWED_COLLECTION_PHOTO_TYPES);
const DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,/;

export function validateCollectionPhotoFile(file: {
  type: string;
  size: number;
}): void {
  if (!ALLOWED_TYPE_SET.has(file.type)) {
    throw new Error(
      "Collection photo must be a PNG, JPEG, or WebP image.",
    );
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    throw new Error("Collection photo file is empty.");
  }
  if (file.size > MAX_COLLECTION_PHOTO_BYTES) {
    throw new Error("Collection photo must be 10 MB or smaller.");
  }
}

export function readCollectionPhoto(file: File): Promise<string> {
  try {
    validateCollectionPhotoFile(file);
  } catch (error) {
    return Promise.reject(
      error instanceof Error
        ? error
        : new Error("Collection photo is invalid."),
    );
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string" && DATA_URL_RE.test(reader.result)) {
        resolve(reader.result);
      } else {
        reject(
          new Error(
            "Collection photo must be a PNG, JPEG, or WebP image.",
          ),
        );
      }
    };
    reader.onerror = () =>
      reject(new Error("Could not read the collection photo."));
    reader.onabort = () =>
      reject(new Error("Reading the collection photo was cancelled."));
    reader.readAsDataURL(file);
  });
}
