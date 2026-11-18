import type { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { WebsitePlaygroundSchema } from "~web/site-playground/schema/WebsitePlaygroundSchema";
import { readArtworkMaterialFn } from "../../../../@game/src/artwork-material/fn/readArtworkMaterialFn.ts";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import site from "../../../site.json" with { type: "json" };

const readItemPreviewFn = (
	item: ItemSchema.Type | undefined,
	materials: readonly MaterialSchema.Type[],
): WebsitePlaygroundSchema.Type["production"]["item"] | undefined => {
	if (item === undefined) return undefined;
	const material = readArtworkMaterialFn({
		materials,
		uid: item.artwork.materialUid,
	});
	if (material === undefined) return undefined;
	return {
		uid: item.uid,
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
	bindings,
}: {
	readonly pack: GamePackSchema.Type;
	readonly packUrl: string;
	readonly packHash: string;
	readonly bindings: typeof site;
}) => {
	const binding = bindings.production;
	const space = pack.config.spaces.find(({ uid }) => uid === binding.boardUid);
	const owner = pack.config.items[binding.itemUid];
	const line = owner?.production?.lines.find(({ uid }) => uid === binding.startProductionUid);
	return {
		projectId: pack.projectId,
		packUrl,
		packHash,
		images: Object.fromEntries(
			Object.entries(bindings.images).map(([role, uid]) => [
				role,
				pack.resources.some(
					(resource) =>
						resource.uid === uid &&
						(resource.type === "image" || resource.type === "artwork"),
				)
					? uid
					: undefined,
			]),
		),
		boards: Object.fromEntries(
			Object.entries(bindings.boards).map(([slot, uid]) => [
				slot,
				pack.config.spaces.some((space) => space.uid === uid) ? uid : undefined,
			]),
		),
		discoveries: bindings.discoveries.map((uid) =>
			readItemPreviewFn(pack.config.items[uid], pack.config.materials),
		),
		production:
			line === undefined ||
			space?.board.filter(({ itemUid }) => itemUid === binding.itemUid).length !== 1
				? undefined
				: {
						...binding,
						item: readItemPreviewFn(owner, pack.config.materials),
					},
	};
};
