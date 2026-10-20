import type { GameConfig } from "~/game-config/type/GameConfig";

/** Encodes canonical fields directly without publishing borrowed snapshot definitions. */
export const encodeGameConfigJsonFn = ({ itemById, ...fields }: GameConfig): string =>
	JSON.stringify({
		...fields,
		items: Object.fromEntries(itemById),
	});
