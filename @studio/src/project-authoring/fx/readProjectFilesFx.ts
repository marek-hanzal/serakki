import type { z } from "zod";
import { Effect, FileSystem } from "effect";

import { admitSerakkiVersionFx } from "~/application-version/fx/admitSerakkiVersionFx";
import { compileGameSourceFx } from "~studio/game-config-compiler/fx/compileGameSourceFx";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { assertUniqueLineUidsFx } from "~studio/project-authoring/fx/assertUniqueLineUidsFx";
import { readPortablePathCollisionFn } from "~/game-directory/fn/readPortablePathCollisionFn";
import { createProjectPathsFx } from "~studio/project-authoring/fx/createProjectPathsFx";
import { readProjectResourceMetadataFx } from "~studio/project-authoring/fx/readProjectResourceMetadataFx";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";

/** Admits the single authored snapshot and its typed media inventory without opening media bodies. */
export const readProjectFilesFx = Effect.fn("readProjectFilesFx")(function* (projectRoot: string) {
	const fileSystem = yield* FileSystem.FileSystem;
	const paths = yield* createProjectPathsFx(projectRoot);
	const source = yield* fileSystem.readFileString(paths.projectFile);
	const snapshot = yield* Effect.try({
		try: () => ProjectSchema.parse(JSON.parse(source)),
		catch: (cause) =>
			new Error(`Studio project ${paths.projectFile} is invalid.`, {
				cause,
			}),
	});
	yield* admitSerakkiVersionFx("Studio project", snapshot.serakki);
	const compilation = yield* compileGameSourceFx({
		path: paths.projectFile,
		value: snapshot.config,
	});
	if (compilation.config === undefined)
		return yield* Effect.fail(new Error("Studio project config is structurally invalid."));
	const config = compilation.config;
	yield* assertUniqueLineUidsFx(prepareGameConfigFn(config), "read-project");
	const targets = (yield* Effect.forEach(snapshot.resources, (resource) =>
		Effect.gen(function* () {
			const source = yield* paths.resourceFileFx(resource);
			return resource.type === "artwork" || resource.type === "image"
				? [
						source,
						yield* paths.resourcePackFileFx({
							uid: resource.uid,
							type: resource.type,
						}),
					]
				: [
						source,
					];
		}),
	)).flat();
	const collision = readPortablePathCollisionFn(targets);
	if (collision !== undefined)
		return yield* Effect.fail(
			new Error(
				`Studio resources ${JSON.stringify(collision.previous)} and ${JSON.stringify(collision.target)} collide on this filesystem.`,
			),
		);
	const resources: z.infer<typeof ResourceProjectionSchema>[] = yield* Effect.forEach(
		snapshot.resources,
		(resource) =>
			Effect.gen(function* () {
				const metadata = yield* readProjectResourceMetadataFx(
					resource.uid,
					resource.type,
					yield* paths.resourceFileFx(resource),
					resource.title,
				);
				if (resource.type !== "artwork" && resource.type !== "image") return metadata;
				const pack = yield* readProjectResourceMetadataFx(
					resource.uid,
					resource.type,
					yield* paths.resourcePackFileFx({
						uid: resource.uid,
						type: resource.type,
					}),
					resource.title,
				);
				return {
					...metadata,
					pack: {
						size: pack.size,
						version: pack.version,
					},
				};
			}),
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
				noteId: IdKeySchema.parse(noteId),
				projectId: config.meta.id,
			}))
			.sort(
				(left, right) => right.updatedAtMs - left.updatedAtMs || right.noteId - left.noteId,
			),
	};
});
