import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";

import { AuthMailArtwork } from "~/authentication-mail/constant/AuthMailArtwork";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
import { withNodeImageProcessingFx } from "~/image-processing/fx/withNodeImageProcessingFx";
import { ImageProcessing } from "~/image-processing/service/ImageProcessing";
import { siteImages } from "~/site-head/constant/siteImages";
import type { WebsiteImagesSchema } from "~/site-playground/schema/WebsiteImagesSchema";

export namespace writeWebsiteMediaFx {
	export interface Props {
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<
			ResourceDescriptorSchema.Type & {
				readonly title: string;
			}
		>;
		readonly publicRoot: string;
		readonly images: WebsiteImagesSchema.Type;
	}
}

/** Document and mail decorations stay beside the prerendered site. */
export const writeWebsiteMediaFx = Effect.fn("writeWebsiteMediaFx")(function* ({
	config,
	resources: sourceResources,
	publicRoot,
	images,
}: writeWebsiteMediaFx.Props) {
	const resources = new Map(
		sourceResources.map((resource) => [
			resource.uid,
			resource,
		]),
	);
	const socialArtwork = resources.get(images["world-unicorn"]);
	const icon = resources.get(config.resources.icon ?? "");
	if (socialArtwork === undefined || icon === undefined)
		return yield* Effect.fail(new Error("Website requires its Unicorn and Icon roles."));
	const mediaRoot = join(publicRoot, "media");
	// Accepted output mutations settle before this batch releases its image workers and output.
	yield* Effect.tryPromise({
		try: () =>
			mkdir(mediaRoot, {
				recursive: true,
			}),
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
	const processing = yield* ImageProcessing;
	for (const media of [
		{
			role: AuthMailArtwork.role,
			path: AuthMailArtwork.path,
			width: AuthMailArtwork.pixels,
			height: AuthMailArtwork.pixels,
		},
		{
			role: "social-preview",
			path: siteImages.socialImagePath,
			width: siteImages.socialImageWidth,
			height: siteImages.socialImageHeight,
		},
	] as const) {
		const artwork = resources.get(images[media.role]);
		if (artwork === undefined)
			return yield* Effect.fail(new Error(`Website requires its ${media.role} image.`));
		const source = yield* Effect.tryPromise({
			try: (signal) =>
				readFile(artwork.path, {
					signal,
				}),
			catch: (cause) => cause,
		});
		const image = yield* processing.processFx({
			bytes: source,
			format: "avif",
			output: "png",
			width: media.width,
			height: media.height,
			fit: "cover",
		});
		yield* Effect.tryPromise({
			try: () => writeFile(join(publicRoot, media.path.slice(1)), image.bytes),
			catch: (cause) => cause,
		}).pipe(Effect.uninterruptible);
	}
	const socialSource = yield* Effect.tryPromise({
		try: (signal) =>
			readFile(socialArtwork.path, {
				signal,
			}),
		catch: (cause) => cause,
	});
	const socialImage = yield* processing.processFx({
		bytes: socialSource,
		format: "avif",
		output: "jpeg",
		width: 1200,
		height: 630,
		fit: "contain",
		background: [
			24,
			18,
			33,
			255,
		],
	});
	yield* Effect.tryPromise({
		try: () =>
			writeFile(join(publicRoot, siteImages.miniImagePath.slice(1)), socialImage.bytes),
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
	const iconSource = yield* Effect.tryPromise({
		try: (signal) =>
			readFile(icon.path, {
				signal,
			}),
		catch: (cause) => cause,
	});
	const iconImage = yield* processing.processFx({
		bytes: iconSource,
		format: "avif",
		output: "png",
		width: 32,
		height: 32,
		fit: "cover",
	});
	const png = Buffer.from(iconImage.bytes);
	const header = Buffer.alloc(22);
	header.writeUInt16LE(1, 2);
	header.writeUInt16LE(1, 4);
	header[6] = 32;
	header[7] = 32;
	header.writeUInt16LE(1, 10);
	header.writeUInt16LE(32, 12);
	header.writeUInt32LE(png.length, 14);
	header.writeUInt32LE(22, 18);
	yield* Effect.tryPromise({
		try: () =>
			writeFile(
				join(mediaRoot, "favicon.ico"),
				Buffer.concat([
					header,
					png,
				]),
			),
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
}, withNodeImageProcessingFx);
