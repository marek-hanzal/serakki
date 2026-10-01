import { Effect } from "effect";
import type { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";

/** Catalog policy tests provide operation callbacks; reaching storage is a fixture error. */
export const UnusedSerapackStorage: SerapackStorage = {
	listFx: Effect.die("Unexpected Serapack list."),
	readFx: () => Effect.die("Unexpected Serapack read."),
	removeFx: () => Effect.die("Unexpected Serapack removal."),
	openUserDirectoryFx: Effect.die("Unexpected Serapack directory open."),
};
