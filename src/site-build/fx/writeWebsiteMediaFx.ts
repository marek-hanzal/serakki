import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ResourceDescriptorSchema } from "~/game-config-resource/schema/ResourceDescriptorSchema";
import type { WebsiteImagesSchema } from "~/site-playground/schema/WebsiteImagesSchema";
import { siteIdentity } from "~/site-head/config/siteIdentity";
import { AuthMailArtwork } from "~/authentication-mail/constant/AuthMailArtwork";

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
	const mediaRoot = join(publicRoot, "media");
	yield* Effect.tryPromise({
		try: () =>
			mkdir(mediaRoot, {
				recursive: true,
			}),
		catch: (cause) => cause,
	});
	yield* Effect.tryPromise({
		try: async () => {
			const socialArtwork = resources.get(images["world-unicorn"]);
			const icon = resources.get(config.resources.icon ?? "");
			const mailArtwork = resources.get(images[AuthMailArtwork.role]);
			if (socialArtwork === undefined || icon === undefined || mailArtwork === undefined)
				throw new Error("Website requires its Unicorn, mail Portal and Icon roles.");
			await sharp(mailArtwork.path)
				.resize(AuthMailArtwork.pixels, AuthMailArtwork.pixels)
				.png()
				.toFile(join(publicRoot, AuthMailArtwork.path.slice(1)));
			await sharp(socialArtwork.path)
				.resize(1200, 630, {
					fit: "contain",
					background: "#181221",
				})
				.flatten({
					background: "#181221",
				})
				.jpeg({
					quality: 86,
				})
				.toFile(join(publicRoot, siteIdentity.miniImagePath.slice(1)));
			const png = await sharp(icon.path).resize(32, 32).png().toBuffer();
			const header = Buffer.alloc(22);
			header.writeUInt16LE(1, 2);
			header.writeUInt16LE(1, 4);
			header[6] = 32;
			header[7] = 32;
			header.writeUInt16LE(1, 10);
			header.writeUInt16LE(32, 12);
			header.writeUInt32LE(png.length, 14);
			header.writeUInt32LE(22, 18);
			await writeFile(
				join(mediaRoot, "favicon.ico"),
				Buffer.concat([
					header,
					png,
				]),
			);
		},
		catch: (cause) => cause,
	});
});
