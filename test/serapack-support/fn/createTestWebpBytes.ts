import { vi } from "vitest";

/** One opaque black pixel in a current static lossless WebP resource. */
export const createTestWebpBytes = (): Uint8Array<ArrayBuffer> =>
	Uint8Array.from(Buffer.from("UklGRhoAAABXRUJQVlA4TA4AAAAvAAAAAAcQEf0PRET/Aw==", "base64"));

export const createAlternateTestWebpBytes = (): Uint8Array<ArrayBuffer> =>
	Uint8Array.from(Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64"));

export const installTestWebpDecoder = () => {
	const close = vi.fn();
	vi.stubGlobal(
		"createImageBitmap",
		vi.fn(async () => ({
			width: 1,
			height: 1,
			close,
		})),
	);
};
