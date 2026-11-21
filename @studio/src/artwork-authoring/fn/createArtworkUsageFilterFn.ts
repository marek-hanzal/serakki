import { match } from "ts-pattern";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { readGameResourceUsagesFn } from "~studio/game-config-resource/fn/readGameResourceUsagesFn";

/** Matches authored references, regardless of channel strength or Material assignment to Items. */
export const createArtworkUsageFilterFn = (
	config: GameConfig,
	filter: ArtworkCollectionFilterSchema.Type,
): ((uid: number) => boolean) => {
	if (filter === "all") return () => true;
	if (filter === "unused") {
		const used = new Set(
			readGameResourceUsagesFn(config).map(({ resourceUid }) => resourceUid),
		);
		return (uid) => !used.has(uid);
	}
	const assigned = new Set(
		config.materials.flatMap((material) => {
			const uid = match(filter)
				.with("albedo", () => material.artworkUid)
				.with("thickness", () => material.translucency?.thicknessArtworkUid)
				.otherwise((channel) => material[channel]?.artworkUid);
			return uid === undefined
				? []
				: [
						uid,
					];
		}),
	);
	return (uid) => assigned.has(uid);
};
