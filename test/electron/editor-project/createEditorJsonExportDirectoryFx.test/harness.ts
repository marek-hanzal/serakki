import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { Effect, FileSystem, PlatformError } from "effect";

import { readProjectFilesFx } from "~/project-authoring/filesystem/fx/readProjectFilesFx";
import { persistProjectFixtureFx } from "~test/project-authoring/filesystem/support/persistProjectFixtureFx";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { GameProjectManifestSchema } from "~/game-config-source/schema/GameProjectManifestSchema";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";

export const filesystemFailure = (method: string) =>
	PlatformError.systemError({
		_tag: "Unknown",
		description: `${method} failed`,
		method,
		module: "FileSystem",
	});

export const writeReimportableProjectFx = (root: string, revision: number, withAudio = false) =>
	persistProjectFixtureFx({
		root,
		next: {
			version: parseVersionFn(editorTestPayload.version),
			config: editorTestPayload.config,
			marker: GameProjectManifestSchema.parse({
				serakki: SerakkiAppVersion,
				revision,
			}),
			resources: withAudio
				? [
						...editorTestPayload.resources,
						{
							uid: "unresolved-waltz",
							type: "music" as const,
							bytes: createTestOggOpusBytesFn(),
						},
						{
							uid: "job-start",
							type: "sfx" as const,
							bytes: createTestOggOpusBytesFn(),
						},
					]
				: editorTestPayload.resources,
		},
	});

export const writeExportSourceExtrasFx = Effect.fn("writeExportSourceExtrasFx")(function* (
	source: string,
) {
	const fileSystem = yield* FileSystem.FileSystem;
	yield* fileSystem.makeDirectory(`${source}/build`);
	for (const directory of [
		"unrelated",
		".git",
		".serakki-cache",
	]) {
		yield* fileSystem.makeDirectory(`${source}/${directory}`);
		yield* fileSystem.writeFileString(`${source}/${directory}/ignored.json`, "unrelated bytes");
	}
	const snapshotPath = `${source}/project.json`;
	const snapshot = ProjectSchema.parse(
		JSON.parse(yield* fileSystem.readFileString(snapshotPath)),
	);
	snapshot.notes["note-one"] = {
		content: "kept",
		itemUids: [],
		resourceUids: [],
		createdAtMs: 1,
		updatedAtMs: 1,
	};
	for (const resource of snapshot.resources) {
		if (resource.uid === "unresolved-waltz") resource.title = "Dusty Plains";
		if (resource.uid === "job-start") resource.title = "Workshop Bell";
	}
	yield* fileSystem.writeFileString(snapshotPath, JSON.stringify(snapshot));
	yield* Effect.all(
		[
			fileSystem.writeFileString(`${source}/build/derived.json`, "{}"),
			fileSystem.writeFileString(`${source}/project.json.tmp`, "transient"),
			fileSystem.writeFileString(`${source}/unrelated.json`, "{}"),
			fileSystem.writeFileString(`${source}/image/unlisted.avif`, "unlisted opaque bytes"),
			fileSystem.writeFileString(`${source}/.gitignore`, "custom/\n"),
		],
		{
			concurrency: "unbounded",
			discard: true,
		},
	);
});

export const readReimportableProjectFx = Effect.fn("readReimportableProjectFx")(function* (
	root: string,
) {
	const project = yield* readProjectFilesFx(root);
	return project;
});

export const readSortedDirectoryFx = (root: string) =>
	Effect.gen(function* () {
		const fileSystem = yield* FileSystem.FileSystem;
		return (yield* fileSystem.readDirectory(root)).sort();
	});
