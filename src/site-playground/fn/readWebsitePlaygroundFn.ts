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

const readItemPreviewFn = (item: ItemSchema.Type) => ({
	description: item.description,
	artwork: {
		default: item.artwork.default,
		scale: item.artwork.scale,
	},
});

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
	const boards: WebsitePlaygroundSchema.Type["boards"] = {};
	for (const slot of websiteBoardSlots) {
		const template = readWebsiteTemplateFn(pack.config, slot);
		if (template !== undefined) boards[slot] = template.uid;
	}
	const discoveries: WebsitePlaygroundSchema.Type["discoveries"] = {};
	for (const slot of websiteDiscoverySlots) {
		const item = readWebsiteDiscoveryFn(pack.config, slot);
		if (item !== undefined) discoveries[slot] = readItemPreviewFn(item);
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
			binding === undefined || owner === undefined
				? undefined
				: {
						...binding,
						item: readItemPreviewFn(owner),
					},
	};
};
