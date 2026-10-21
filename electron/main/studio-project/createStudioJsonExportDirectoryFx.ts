import { Exit, FileSystem, Path } from "effect";
import { Effect } from "effect";

import { readStudioJsonExportFx } from "./readStudioJsonExportFx";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";

const copyPortableStudioProjectFx = Effect.fn("copyPortableStudioProjectFx")(function* ({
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
		...snapshot.resources.flatMap(({ uid, type }) =>
			type === "artwork" || type === "image"
				? [
						path.join(type, `${uid}.avif`),
						path.join(type, `${uid}.pack.avif`),
					]
				: [
						path.join(type, `${uid}.ogg`),
					],
		),
	];
	files.sort();
	for (const relative of files) {
		const sourceFile = path.join(canonicalSource, relative);
		const targetFile = path.join(target, relative);
		const info = yield* fileSystem.stat(sourceFile);
		if (info.type !== "File")
			return yield* Effect.fail(new Error(`Studio export source ${relative} is not a file.`));
		yield* fileSystem.makeDirectory(path.dirname(targetFile), {
			recursive: true,
		});
		yield* fileSystem.copyFile(sourceFile, targetFile);
	}
});

const validateStudioJsonExportTreeFx = Effect.fn("validateStudioJsonExportTreeFx")(function* (
	root: string,
	files: ReadonlyArray<string>,
) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	for (const file of files) {
		const target = path.join(root, file);
		const info = yield* fileSystem.stat(target);
		if (info.type !== "File" && info.type !== "Directory")
			return yield* Effect.fail(new Error(`Studio export entry ${file} is not portable.`));
	}
});

export namespace createStudioJsonExportDirectoryFx {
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

/** Creates and owns one new directly re-openable portable Studio project directory. */
export const createStudioJsonExportDirectoryFx = Effect.fn("createStudioJsonExportDirectoryFx")(
	function* ({ directoryName, parent, source }: createStudioJsonExportDirectoryFx.Props) {
		const fileSystem = yield* FileSystem.FileSystem;
		const path = yield* Path.Path;
		const canonicalParent = yield* fileSystem.realPath(parent);
		const canonicalSource = yield* fileSystem.realPath(source);
		const parentInfo = yield* fileSystem.stat(canonicalParent);
		if (parentInfo.type !== "Directory")
			return yield* Effect.fail(new Error(`The Studio export destination is not a folder.`));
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
							new Error("The export folder must be outside the open Studio project."),
						);
					yield* copyPortableStudioProjectFx({
						source,
						target,
					});
					const { files, project } = yield* readStudioJsonExportFx(target);
					yield* validateStudioJsonExportTreeFx(target, files);
					return {
						json: files.filter((file) => file.endsWith(".json")).length,
						resources: project.resources.length,
						revision: project.marker.revision,
						root: target,
					} satisfies createStudioJsonExportDirectoryFx.Success;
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
