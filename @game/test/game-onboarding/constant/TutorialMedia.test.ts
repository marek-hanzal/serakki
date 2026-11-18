import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readMaterialBakeResourceUidFn } from "~/artwork-material/fn/readMaterialBakeResourceUidFn";
import { TutorialConfig } from "~/game-onboarding/constant/TutorialConfig";
import { TutorialMedia } from "~/game-onboarding/constant/TutorialMedia";
import { withNodeImageProcessingFx } from "~/image-processing/fx/withNodeImageProcessingFx";
import { ImageProcessing } from "~/image-processing/service/ImageProcessing";

it("opens bundled practice Materials from flat images with matching padded placement dimensions", async () => {
	const media = new Map<number, (typeof TutorialMedia)[number]>(
		TutorialMedia.map((resource) => [
			resource.uid,
			resource,
		]),
	);
	for (const usage of readGameResourceUsagesFn(prepareGameConfigFn(TutorialConfig)))
		expect(media.get(usage.resourceUid)?.type).toBe(usage.resourceType);
	await Effect.runPromise(
		withNodeImageProcessingFx(
			Effect.gen(function* () {
				const processor = yield* ImageProcessing;
				for (const material of TutorialConfig.materials) {
					const maskUid = readMaterialBakeResourceUidFn(material, "mask");
					const resource = maskUid === undefined ? undefined : media.get(maskUid);
					if (!resource) throw Error("Missing prepared tutorial texture");
					const bytes = yield* Effect.tryPromise(() =>
						readFile(resolve(resource.url.slice(1))),
					);
					const decoded = yield* processor.processFx({
						bytes,
						format: "avif",
						output: "rgba",
					});
					const mask = material.baked?.mask;
					if (!mask) throw Error("Missing tutorial placement data");
					expect(decoded.width).toBe(mask.width + 2 * mask.padding);
					expect(decoded.height).toBe(mask.height + 2 * mask.padding);
					expect(
						decoded.bytes.every((value, index) => index % 4 !== 3 || value === 255),
					).toBe(true);
				}
			}),
		),
	);
});
