import { Effect, FileSystem } from "effect";

import { admitSerakkiVersionFx } from "~/application-version/fx/admitSerakkiVersionFx";
import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { assertUniqueLineUidsFx } from "~/project-authoring/fx/assertUniqueLineUidsFx";
import { readPortableProjectFileCollisionFn } from "~/project-authoring/fn/readPortableProjectFileCollisionFn";
import { createProjectPathsFx } from "~/project-authoring/fx/createProjectPathsFx";
import { readProjectResourceMetadataFx } from "~/project-authoring/fx/readProjectResourceMetadataFx";

/** Admits the single authored snapshot and its typed media inventory without opening media bodies. */
export const readProjectFilesFx = Effect.fn("readProjectFilesFx")(function* (projectRoot: string) {
	const fileSystem = yield* FileSystem.FileSystem;
	const paths = yield* createProjectPathsFx(projectRoot);
	const source = yield* fileSystem.readFileString(paths.projectFile);
	const snapshot = yield* Effect.try({
		try: () => ProjectSchema.parse(JSON.parse(source)),
		catch: (cause) =>
			new Error(`Editor project ${paths.projectFile} is invalid.`, {
				cause,
			}),
	});
	yield* admitSerakkiVersionFx("Editor project", snapshot.serakki);
	const compilation = yield* compileGameSourcesFx([
		{
			path: paths.projectFile,
			value: snapshot.config,
		},
	]);
	if (compilation.config === undefined)
		return yield* Effect.fail(new Error("Editor project config is structurally invalid."));
	const config = compilation.config;
	yield* assertUniqueLineUidsFx(prepareGameConfigFn(config), "read-project");
	const targets = yield* Effect.forEach(snapshot.resources, (resource) =>
		paths.resourceFileFx(resource),
	);
	const collision = readPortableProjectFileCollisionFn(targets);
	if (collision !== undefined)
		return yield* Effect.fail(
			new Error(
				`Editor resources ${JSON.stringify(collision.previous)} and ${JSON.stringify(collision.target)} collide on this filesystem.`,
			),
		);
	const resources = yield* Effect.forEach(snapshot.resources, (resource) =>
		paths
			.resourceFileFx(resource)
			.pipe(
				Effect.flatMap((target) =>
					readProjectResourceMetadataFx(
						resource.uid,
						resource.type,
						target,
						resource.title,
					),
				),
			),
	);
	return {
		version: snapshot.version,
		marker: {
			serakki: snapshot.serakki,
			revision: snapshot.revision,
		},
		config,
		resources,
		notes: Object.entries(snapshot.notes)
			.map(([noteId, body]) => ({
				...body,
				noteId,
				projectId: config.meta.id,
			}))
			.sort(
				(left, right) =>
					right.updatedAtMs - left.updatedAtMs || right.noteId.localeCompare(left.noteId),
			),
	};
});
