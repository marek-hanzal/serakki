import { FileSystem } from "effect";
import { Effect } from "effect";

import { readProjectFilesFx } from "~/project-authoring/filesystem/fx/readProjectFilesFx";

/** Opens one complete portable Editor project with the production filesystem readers. */
export const readEditorJsonExportFx = Effect.fn("readEditorJsonExportFx")(function* (root: string) {
	const fileSystem = yield* FileSystem.FileSystem;
	const project = yield* readProjectFilesFx(root);
	return {
		files: yield* fileSystem.readDirectory(root, {
			recursive: true,
		}),
		project,
	};
});
