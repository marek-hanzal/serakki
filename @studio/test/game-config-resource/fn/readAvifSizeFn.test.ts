import { expect, it } from "vitest";

import { readAvifSizeFn } from "~studio/game-config-resource/fn/readAvifSizeFn";
import { createTestImage } from "~test/image-processing/testImage";

it("reads the encoded size from the AVIF header and states none for other bytes", async () => {
	const bytes = await createTestImage({
		width: 600,
		height: 7,
		color: [
			0,
			0,
			255,
			128,
		],
	});
	expect(readAvifSizeFn(bytes)).toEqual({
		width: 600,
		height: 7,
	});
	expect(readAvifSizeFn(bytes.subarray(0, 64))).toBeUndefined();
	const shortIspe = Uint8Array.from(bytes);
	const ispe = Buffer.from(shortIspe).indexOf("ispe");
	new DataView(shortIspe.buffer).setUint32(ispe - 4, 12);
	expect(readAvifSizeFn(shortIspe)).toBeUndefined();
	expect(
		readAvifSizeFn(
			await createTestImage({
				width: 3,
				height: 3,
				format: "png",
			}),
		),
	).toBeUndefined();
});
