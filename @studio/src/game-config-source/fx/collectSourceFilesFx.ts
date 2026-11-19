import { FileSystem, Path } from "effect";
import { Effect } from "effect";
import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";

export namespace collectSourceFilesFx {
	export interface Props {
		input: string;
	}
}

/** Collects deterministic JSON and resource paths from one authoring directory. */
export const collectSourceFilesFx = Effect.fn("collectSourceFilesFx")(function* ({
	input,
}: collectSourceFilesFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const root = path.resolve(input);
	const json: Array<string> = [];
	const resources: Array<string> = [];
	const project = path.join(root, "project.json");
	if (yield* fileSystem.exists(project)) json.push(project);
	for (const type of [
		"artwork",
		"image",
		"music",
		"sfx",
		"material",
	] as const) {
		const extension = `.${readResourceExtensionFn(type)}`;
		const directory = path.join(root, type);
		if (!(yield* fileSystem.exists(directory))) continue;
		for (const file of yield* fileSystem.readDirectory(directory)) {
			if (file.endsWith(extension)) resources.push(path.join(directory, file));
		}
	}
	return {
		root,
		json: json.sort(),
		resources: resources.sort((left, right) => left.localeCompare(right)),
	} as const;
});
