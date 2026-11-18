import { join } from "node:path";
import { DiagnosticLogFiles } from "~/application-diagnostics/constant/DiagnosticLogFiles";
import type { SerakkiUserDataPaths } from "~/application-data/type/SerakkiUserDataPaths";

/** Resolves every Serakki-owned namespace directly below the supplied data root. */
export const createSerakkiUserDataPathsFn = (root: string): SerakkiUserDataPaths => {
	const gameRoot = join(root, "game");
	const studioRoot = join(root, "studio");
	return {
		root,
		diagnostics: join(root, DiagnosticLogFiles.directory),
		game: {
			root: gameRoot,
			games: join(gameRoot, "games"),
			incidents: join(gameRoot, "incidents"),
			preferences: join(gameRoot, "preferences"),
			saves: join(gameRoot, "saves"),
		},
		studio: {
			catalog: join(studioRoot, "projects.json"),
			projects: join(studioRoot, "projects"),
			runtime: join(studioRoot, "runtime.json"),
		},
	};
};
