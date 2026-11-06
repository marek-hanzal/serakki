import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

/** Bind a shareable read URL to a publication without putting the write token in the URL. */
export const readArtworkDownloadPinFn = (token: string): string =>
	bytesToHex(sha256(new TextEncoder().encode(token)));
