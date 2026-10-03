import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import type { ExtractedSerapack } from "~/serapack-admission/type/ExtractedSerapack";
import { readWebsiteImageUrlFn } from "../../src/artwork/fn/readWebsiteImageUrlFn";
import { WebsiteBindingsSchema } from "../../src/playground/schema/WebsiteBindingsSchema";
import { websiteImageWidths } from "../../src/artwork/config/websiteImageWidths";

export namespace writeWebsiteMediaFx {
	export interface Props {
		readonly pack: ExtractedSerapack;
		readonly publicRoot: string;
		readonly images: WebsiteBindingsSchema.Type["images"];
	}
}

/** Page illustrations bind only Image UIDs; gameplay publishes the original packed resources unchanged. */
export const writeWebsiteMediaFx = Effect.fn("writeWebsiteMediaFx")(
	({ pack, publicRoot, images }: writeWebsiteMediaFx.Props) =>
		Effect.tryPromise({
			try: async () => {
				const resources = new Map(
					pack.resources.map((resource) => [
						resource.uid,
						resource,
					]),
				);
				const mediaRoot = join(publicRoot, "media");
				await mkdir(join(mediaRoot, "playground"), {
					recursive: true,
				});
				for (const resource of pack.resources) {
					const extension =
						resource.type === "music" || resource.type === "sfx" ? "ogg" : "avif";
					await copyFile(
						resource.path,
						join(mediaRoot, "playground", `${resource.uid}.${extension}`),
					);
				}
				const published = new Set<string>();
				for (const role of WebsiteBindingsSchema.shape.images.keyType.options) {
					const imageUid = images[role];
					const renditionWidth = websiteImageWidths[role];
					const resource = resources.get(imageUid);
					if (resource?.type !== "image")
						throw new Error(`Website needs Image ${imageUid}.`);
					const metadata = await sharp(resource.path).metadata();
					for (const width of [
						renditionWidth,
						Math.min(renditionWidth, 640),
					]) {
						const url = readWebsiteImageUrlFn(imageUid, width);
						if (published.has(url)) continue;
						published.add(url);
						const target = join(publicRoot, url.slice(1));
						await mkdir(dirname(target), {
							recursive: true,
						});
						// A page rendition never replaces the original /media/playground resource.
						if (metadata.width !== undefined && metadata.width <= width)
							await copyFile(resource.path, target);
						else
							await sharp(resource.path)
								.resize({
									width,
									withoutEnlargement: true,
								})
								.avif({
									quality: 70,
									effort: 4,
									chromaSubsampling: "4:4:4",
								})
								.toFile(target);
					}
				}
				const hero = resources.get(pack.config.resources.hero ?? "");
				const icon = resources.get(pack.config.resources.icon ?? "");
				if (hero === undefined || icon === undefined)
					throw new Error("Website requires packed Hero and Icon roles.");
				await sharp(hero.path)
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
					.toFile(join(mediaRoot, "hero-social.jpg"));
				for (const size of [
					16,
					32,
					180,
					192,
					512,
				]) {
					await sharp(icon.path)
						.resize(size, size)
						.png()
						.toFile(join(mediaRoot, `icon-${size}.png`));
				}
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
		}),
);
