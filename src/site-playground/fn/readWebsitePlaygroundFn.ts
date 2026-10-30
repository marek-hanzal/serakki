import type { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readHostedResourceUrlFn } from "~/hosted-publication/fn/readHostedResourceUrlFn";
import type { WebsiteImagesSchema } from "~/site-playground/schema/WebsiteImagesSchema";
import type { WebsitePlaygroundSchema } from "~/site-playground/schema/WebsitePlaygroundSchema";
import { readWebsiteDiscoveryFn } from "~/site-playground/fn/readWebsiteDiscoveryFn";
import { websiteDiscoverySlots } from "~/site-playground/constant/websiteDiscoverySlots";
import { readWebsiteLineBindingFn } from "~/site-playground/fn/readWebsiteLineBindingFn";
import { readWebsiteTemplateFn } from "~/site-playground/fn/readWebsiteTemplateFn";
import { websiteBoardSlots } from "~/site-playground/constant/websiteBoardSlots";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";

const readItemPreviewFn = (
	item: ItemSchema.Type,
	materials: readonly MaterialSchema.Type[],
): NonNullable<WebsitePlaygroundSchema.Type["production"]>["item"] | undefined => {
	const [baseUid, overlayUid] = item.artwork.default;
	const base = readArtworkMaterialFn({
		materials,
		uid: baseUid,
	});
	if (base === undefined) return undefined;
	const overlay =
		overlayUid === undefined
			? undefined
			: readArtworkMaterialFn({
					materials,
					uid: overlayUid,
				});
	if (overlayUid !== undefined && overlay === undefined) return undefined;
	return {
		description: item.description,
		artwork: {
			default:
				overlay === undefined
					? [
							base.artworkUid,
						]
					: [
							base.artworkUid,
							overlay.artworkUid,
						],
			scale: item.artwork.scale,
		},
	};
};

/** Prerendered copy and exact runtime bindings come from the same admitted publication. */
export const readWebsitePlaygroundFn = ({
	pack,
	packUrl,
	packHash,
	images,
}: {
	readonly pack: GamePackSchema.Type;
	readonly packUrl: string;
	readonly packHash: string;
	readonly images: WebsiteImagesSchema.Type;
}): WebsitePlaygroundSchema.Type => {
	const binding = readWebsiteLineBindingFn(pack.config);
	const owner = binding === undefined ? undefined : pack.config.items[binding.itemUid];
	const productionPreview =
		owner === undefined ? undefined : readItemPreviewFn(owner, pack.config.materials);
	const boards: WebsitePlaygroundSchema.Type["boards"] = {};
	for (const slot of websiteBoardSlots) {
		const template = readWebsiteTemplateFn(pack.config, slot);
		if (template !== undefined) boards[slot] = template.uid;
	}
	const discoveries: WebsitePlaygroundSchema.Type["discoveries"] = {};
	for (const slot of websiteDiscoverySlots) {
		const item = readWebsiteDiscoveryFn(pack.config, slot);
		if (item === undefined) continue;
		const preview = readItemPreviewFn(item, pack.config.materials);
		if (preview !== undefined) discoveries[slot] = preview;
	}
	return {
		projectId: pack.projectId,
		packUrl,
		packHash,
		images,
		resources: Object.fromEntries(
			pack.resources.map(
				(resource) =>
					[
						resource.uid,
						readHostedResourceUrlFn(packUrl, resource),
					] as const,
			),
		),
		boards,
		discoveries,
		production:
			binding === undefined || productionPreview === undefined
				? undefined
				: {
						...binding,
						item: productionPreview,
					},
	};
};
