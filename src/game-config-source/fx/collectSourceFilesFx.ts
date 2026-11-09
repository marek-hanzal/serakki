import { FileSystem, Path } from "effect";
import { Effect } from "effect";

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
	for (const { extension, type } of [
		{
			extension: ".avif",
			type: "artwork",
		},
		{
			extension: ".avif",
			type: "image",
		},
		{
			extension: ".ogg",
			type: "music",
		},
		{
			extension: ".ogg",
			type: "sfx",
		},
		{
			extension: ".avif",
			type: "material",
		},
		{
			extension: ".f16",
			type: "material",
		},
	] as const) {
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
