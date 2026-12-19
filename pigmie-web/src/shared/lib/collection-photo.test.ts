import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_COLLECTION_PHOTO_BYTES,
  readCollectionPhoto,
  validateCollectionPhotoFile,
} from "./collection-photo";

function makeFakeFile(type: string, size: number, name = "evidence.png"): File {
  return { name, type, size } as unknown as File;
}

describe("collection photo validation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects unsupported MIME types before reading or base64 encoding", async () => {
    const fileReaderSpy = vi.fn();
    vi.stubGlobal("FileReader", fileReaderSpy);

    for (const badType of ["image/gif", "image/svg+xml", "image/heic", "application/pdf", ""]) {
      const file = makeFakeFile(badType, 1024);
      expect(() => validateCollectionPhotoFile(file)).toThrow(
        "PNG, JPEG, or WebP",
      );
      await expect(readCollectionPhoto(file)).rejects.toThrow(
        "PNG, JPEG, or WebP",
      );
    }

    expect(fileReaderSpy).not.toHaveBeenCalled();
  });

  it("rejects empty files and files larger than 10 MB before reading", async () => {
    const fileReaderSpy = vi.fn();
    vi.stubGlobal("FileReader", fileReaderSpy);

    await expect(
      readCollectionPhoto(makeFakeFile("image/jpeg", 0)),
    ).rejects.toThrow("empty");
    await expect(
      readCollectionPhoto(
        makeFakeFile("image/png", MAX_COLLECTION_PHOTO_BYTES + 1),
      ),
    ).rejects.toThrow("10 MB");

    expect(fileReaderSpy).not.toHaveBeenCalled();
  });

  it("encodes valid PNG, JPEG, and WebP files up to 10 MB", async () => {
    for (const mime of ["image/png", "image/jpeg", "image/webp"]) {
      const encoded = `data:${mime};base64,QUJDRA==`;
      class MockFileReader {
        result: string | ArrayBuffer | null = null;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        onabort: (() => void) | null = null;
        readAsDataURL() {
          this.result = encoded;
          this.onload?.();
        }
      }
      vi.stubGlobal("FileReader", MockFileReader);

      await expect(
        readCollectionPhoto(makeFakeFile(mime, MAX_COLLECTION_PHOTO_BYTES)),
      ).resolves.toBe(encoded);
    }
  });

  it("rejects encoded results whose data URL header is not png/jpeg/webp", async () => {
    class BadResultFileReader {
      result: string | ArrayBuffer | null = null;
      onload: (() => void) | null = null;
      readAsDataURL() {
        this.result = "data:image/gif;base64,R0lGODlh";
        this.onload?.();
      }
    }
    vi.stubGlobal("FileReader", BadResultFileReader);

    await expect(
      readCollectionPhoto(makeFakeFile("image/png", 1024)),
    ).rejects.toThrow("PNG, JPEG, or WebP");
  });
});
