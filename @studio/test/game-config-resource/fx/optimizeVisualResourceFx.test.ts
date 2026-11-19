import { Effect } from "effect";
import { expect, it } from "vitest";

import { optimizeVisualResourceFx } from "~studio/game-config-resource/fx/optimizeVisualResourceFx";
import { withNodeImageProcessingFx } from "~studio/image-processing/fx/withNodeImageProcessingFx";
import { createTestImage, readTestImage } from "~test/image-processing/testImage";

it("prepares only oversized Artwork for pack delivery while preserving the full source and exact other bodies", async () => {
	const source = await createTestImage({
		width: 768,
		height: 768,
	});
	const small = await createTestImage({
		width: 4,
		height: 4,
	});
	const before = source.slice();
	const packed = await Effect.runPromise(
		Effect.gen(function* () {
			const packed = yield* optimizeVisualResourceFx({
				bytes: source,
				type: "artwork",
			});
			expect(
				yield* optimizeVisualResourceFx({
					bytes: small,
					type: "artwork",
				}),
			).toBe(small);
			expect(
				yield* optimizeVisualResourceFx({
					bytes: source,
					type: "image",
				}),
			).toBe(source);
			return packed;
		}).pipe(withNodeImageProcessingFx),
	);
	expect(source).toEqual(before);
	expect(await readTestImage(packed)).toMatchObject({
		width: 512,
		height: 512,
	});
});
