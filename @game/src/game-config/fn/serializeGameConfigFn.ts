import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { normalizeGameConfigFn } from "~/game-config/fn/normalizeGameConfigFn";

/** Publishes a detached, field-normalized DTO; the runtime catalog never crosses JSON or IPC. */
export const serializeGameConfigFn = ({
	itemById,
	spaces,
	...fields
}: GameConfig): GameConfigSchema.Type =>
	normalizeGameConfigFn({
		...fields,
		spaces: spaces.map(({ topology: _topology, ...space }) => space),
		items: Object.fromEntries(itemById),
	});
