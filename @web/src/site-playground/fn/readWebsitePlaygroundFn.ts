import type { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readWebsitePackResourceUrlFn } from "~web/site-playground/fn/readWebsitePackResourceUrlFn";
import type { WebsiteImagesSchema } from "~web/site-playground/schema/WebsiteImagesSchema";
import type { WebsitePlaygroundSchema } from "~web/site-playground/schema/WebsitePlaygroundSchema";
import { readWebsiteDiscoveryFn } from "~web/site-playground/fn/readWebsiteDiscoveryFn";
import { websiteDiscoverySlots } from "~web/site-playground/constant/websiteDiscoverySlots";
import { readWebsiteLineBindingFn } from "~web/site-playground/fn/readWebsiteLineBindingFn";
import { readWebsiteSpaceFn } from "~web/site-playground/fn/readWebsiteSpaceFn";
import { websiteBoardSlots } from "~web/site-playground/constant/websiteBoardSlots";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";

const readItemPreviewFn = (
	item: ItemSchema.Type,
	materials: readonly MaterialSchema.Type[],
): NonNullable<WebsitePlaygroundSchema.Type["production"]>["item"] | undefined => {
	const material = readArtworkMaterialFn({
		materials,
		uid: item.artwork.materialUid,
	});
	if (material === undefined) return undefined;
	return {
		description: item.description,
		artwork: {
			artworkUid: material.artworkUid,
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
		const space = readWebsiteSpaceFn(pack.config, slot);
		if (space !== undefined) boards[slot] = space.uid;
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
						readWebsitePackResourceUrlFn(packUrl, resource),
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
