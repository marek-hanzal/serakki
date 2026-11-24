import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

/** The library a resource type returns to; Artwork and Image keep the visit's catalogue search. */
export const readStudioResourceListTargetFn = (
	type: Exclude<ResourceTypeSchema.Type, "material">,
	projectId: string,
) => {
	switch (type) {
		case "artwork":
		case "image":
			return {
				to: "/studio/$projectId/visual/$visualType",
				params: {
					projectId,
					visualType: type,
				},
				search: true,
			} as const;
		case "music":
		case "sfx":
			return {
				to: "/studio/$projectId/audio/$audioType",
				params: {
					projectId,
					audioType: type,
				},
			} as const;
		default:
			return type satisfies never;
	}
};
