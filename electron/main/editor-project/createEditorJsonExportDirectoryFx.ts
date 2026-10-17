import { Exit, FileSystem, Path } from "effect";
import { Effect } from "effect";

import { readEditorJsonExportFx } from "./readEditorJsonExportFx";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";

const copyPortableEditorProjectFx = Effect.fn("copyPortableEditorProjectFx")(function* ({
	source,
	target,
}: {
	readonly source: string;
	readonly target: string;
}) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const canonicalSource = yield* fileSystem.realPath(source);
	const snapshotSource = yield* fileSystem.readFileString(
		path.join(canonicalSource, "project.json"),
	);
	const snapshot = yield* Effect.try(() => ProjectSchema.parse(JSON.parse(snapshotSource)));
	const files = [
		"project.json",
		...snapshot.resources.map(({ uid, type }) =>
			path.join(type, `${uid}.${type === "music" || type === "sfx" ? "ogg" : "avif"}`),
		),
	];
	files.sort();
	for (const relative of files) {
		const sourceFile = path.join(canonicalSource, relative);
		const targetFile = path.join(target, relative);
		const info = yield* fileSystem.stat(sourceFile);
		if (info.type !== "File")
			return yield* Effect.fail(new Error(`Editor export source ${relative} is not a file.`));
		yield* fileSystem.makeDirectory(path.dirname(targetFile), {
			recursive: true,
		});
		yield* fileSystem.copyFile(sourceFile, targetFile);
	}
});

const validateEditorJsonExportTreeFx = Effect.fn("validateEditorJsonExportTreeFx")(function* (
	root: string,
	files: ReadonlyArray<string>,
) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	for (const file of files) {
		const target = path.join(root, file);
		const info = yield* fileSystem.stat(target);
		if (info.type !== "File" && info.type !== "Directory")
			return yield* Effect.fail(new Error(`Editor export entry ${file} is not portable.`));
	}
});

export namespace createEditorJsonExportDirectoryFx {
	export interface Props {
		readonly directoryName: string;
		readonly parent: string;
		readonly source: string;
	}

	export interface Success {
		readonly json: number;
		readonly resources: number;
		readonly revision: number;
		readonly root: string;
	}
}

/** Creates and owns one new directly re-openable portable Editor project directory. */
export const createEditorJsonExportDirectoryFx = Effect.fn("createEditorJsonExportDirectoryFx")(
	function* ({ directoryName, parent, source }: createEditorJsonExportDirectoryFx.Props) {
		const fileSystem = yield* FileSystem.FileSystem;
		const path = yield* Path.Path;
		const canonicalParent = yield* fileSystem.realPath(parent);
		const canonicalSource = yield* fileSystem.realPath(source);
		const parentInfo = yield* fileSystem.stat(canonicalParent);
		if (parentInfo.type !== "Directory")
			return yield* Effect.fail(new Error(`The Editor export destination is not a folder.`));
		return yield* Effect.acquireUseRelease(
			fileSystem.makeTempDirectory({
				directory: canonicalParent,
				prefix: `${directoryName}-json-`,
			}),
			(target) =>
				Effect.gen(function* () {
					const relativeToSource = path.relative(canonicalSource, target);
					const targetInsideSource =
						!path.isAbsolute(relativeToSource) &&
						relativeToSource.split(path.sep)[0] !== "..";
					if (targetInsideSource)
						return yield* Effect.fail(
							new Error("The export folder must be outside the open Editor project."),
						);
					yield* copyPortableEditorProjectFx({
						source,
						target,
					});
					const { files, project } = yield* readEditorJsonExportFx(target);
					yield* validateEditorJsonExportTreeFx(target, files);
					return {
						json: files.filter((file) => file.endsWith(".json")).length,
						resources: files.filter(
							(file) => file.endsWith(".avif") || file.endsWith(".ogg"),
						).length,
						revision: project.marker.revision,
						root: target,
					} satisfies createEditorJsonExportDirectoryFx.Success;
				}),
			(target, exit) =>
				Exit.isSuccess(exit)
					? Effect.void
					: fileSystem
							.remove(target, {
								force: true,
								recursive: true,
							})
							.pipe(Effect.ignore),
		);
	},
);
