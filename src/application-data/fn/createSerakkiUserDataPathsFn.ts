import { join } from "node:path";
import { DiagnosticLogFiles } from "~shared/DiagnosticLogMetadata";
import type { SerakkiUserDataPaths } from "~/application-data/type/SerakkiUserDataPaths";

/** Resolves every Serakki-owned namespace directly below the supplied data root. */
export const createSerakkiUserDataPathsFn = (root: string): SerakkiUserDataPaths => {
	const gameRoot = join(root, "game");
	const editorRoot = join(root, "editor");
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
		editor: {
			root: editorRoot,
			catalog: join(editorRoot, "projects.json"),
			projects: join(editorRoot, "projects"),
			runtime: join(editorRoot, "runtime.json"),
		},
	};
};
