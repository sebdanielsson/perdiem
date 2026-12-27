import type { ReceiptType } from "../shared/model.ts";

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

/** What the file is, judged by its content rather than by what the upload claims. */
export function detectType(bytes: Uint8Array): ReceiptType | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 12) === "WEBP") return "image/webp";
  if (ascii(bytes, 0, 5) === "%PDF-") return "application/pdf";
  if (
    ascii(bytes, 4, 8) === "ftyp" &&
    ["heic", "heix", "mif1", "msf1"].includes(ascii(bytes, 8, 12))
  ) {
    return "image/heic";
  }
  return null;
}

export function cleanFilename(name: string | undefined): string {
  const cleaned = (name ?? "").replace(/[\p{Cc}\p{Cf}/\\:*?"<>|]/gu, "_").trim();
  const extension = /\.\w{1,8}$/.exec(cleaned)?.[0] ?? "";
  // By whole characters: half an emoji cannot be encoded in a header.
  const stem = Array.from(cleaned.slice(0, cleaned.length - extension.length))
    .slice(0, 140)
    .join("");
  return /^\.*$/.test(stem + extension) ? "receipt" : stem + extension;
}

/** RFC 6266, with the name encoded so that any character is safe in the header. */
export function contentDisposition(filename: string): string {
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `inline; filename*=UTF-8''${encoded}`;
}
