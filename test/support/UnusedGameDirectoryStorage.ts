import { Effect } from "effect";
import type { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";

/** Catalog policy tests provide operation callbacks; reaching storage is a fixture error. */
export const UnusedGameDirectoryStorage: GameDirectoryStorage = {
	listFx: Effect.die("Unexpected GameDirectory list."),
	readFx: () => Effect.die("Unexpected GameDirectory read."),
	removeFx: () => Effect.die("Unexpected GameDirectory removal."),
	releaseResourcesFx: () => Effect.void,
	importFx: () => Effect.die("Unexpected GameDirectory import."),
	installStudioBuildFx: () => Effect.die("Unexpected Studio Build installation."),
};
