import { detectType } from "./receipts.ts";
import type { Picture } from "./user-store.ts";

/** A row in the user's database can hold 2 MB. */
const MAX_BYTES = 1_000_000;

/**
 * The picture that the identity provider has of the user. perdiem keeps a copy, so that browsers
 * only load images from perdiem itself. Null if there is none: it must not stop the sign-in.
 */
export async function downloadPicture(
  address: string | null,
  issuer: string,
): Promise<Picture | null> {
  if (!address || !URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.protocol !== "https:" && url.origin !== new URL(issuer).origin) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
    const data = response.ok ? await readUpTo(MAX_BYTES, response) : null;
    const contentType = data && detectType(new Uint8Array(data, 0, Math.min(data.byteLength, 16)));
    // Only Safari shows HEIC.
    if (!contentType || contentType === "application/pdf" || contentType === "image/heic") {
      return null;
    }
    return { data, contentType };
  } catch (error) {
    console.warn("No profile picture", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Null if there is more. The length in the header can be missing. */
async function readUpTo(limit: number, response: Response): Promise<ArrayBuffer | null> {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  const body = response.body as ReadableStream<Uint8Array<ArrayBuffer>> | null;
  for await (const chunk of body ?? []) {
    size += chunk.byteLength;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  return new Blob(chunks).arrayBuffer();
}
