import type { GamePackSchema } from "../schema/GamePackSchema";

/** Project Artwork is the catalog cover; the splash Image is the fallback. */
export const readGamePackCoverFn = (pack: GamePackSchema.Type) =>
	pack.resources.find(
		({ uid, type }) => type === "artwork" && uid === pack.config.resources.icon,
	) ??
	pack.resources.find(({ uid, type }) => type === "image" && uid === pack.config.resources.hero);
