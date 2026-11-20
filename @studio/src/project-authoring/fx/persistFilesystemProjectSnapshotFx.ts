import { Effect, FileSystem } from "effect";
import { match, P } from "ts-pattern";

import type { FilesystemWrite } from "~/filesystem-write/service/FilesystemWrite";
import type { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { serializeProjectSnapshotFn } from "~studio/project-authoring/fn/serializeProjectSnapshotFn";
import { persistSnapshotFx } from "~/snapshot-persistence/fx/persistSnapshotFx";
import type { ProjectState } from "~studio/project-authoring/type/ProjectState";
import { withProjectLockFx } from "~studio/project-authoring/fx/withProjectLockFx";
import { readPortablePathCollisionFn } from "~/game-directory/fn/readPortablePathCollisionFn";
import type { MemoryProjectResource } from "~studio/project-resource/type/MemoryProjectResource";

/**
 * A single filesystem target: changed media first, atomic project snapshot, then obsolete media.
 * `project.json.pending` is renamed over `project.json`; a failed replacement keeps the previous
 * complete JSON and its cleanup failure stays in the publication Cause. Atomicity covers the JSON
 * only, never media operations. Unrelated entries, including `.git`, are preserved.
 */
export const persistFilesystemProjectSnapshotFx = Effect.fn("persistFilesystemProjectSnapshotFx")(
	function* ({
		snapshot,
		state,
		filesystemWrite,
	}: {
		readonly snapshot: createMemoryProjectRepositoryFx.Snapshot;
		readonly state: ProjectState;
		readonly filesystemWrite: FilesystemWrite;
	}) {
		const fileSystem = yield* FileSystem.FileSystem;
		const targets = (yield* Effect.forEach(snapshot.project.resources, (resource) =>
			Effect.gen(function* () {
				const source = yield* state.paths.resourceFileFx(resource);
				return resource.type === "artwork" || resource.type === "image"
					? [
							source,
							yield* state.paths.resourcePackFileFx({
								uid: resource.uid,
								type: resource.type,
							}),
						]
					: [
							source,
						];
			}),
		)).flat();
		const resources = new Map(
			snapshot.project.resources.map((resource) => [
				resource.uid,
				resource,
			]),
		);
		const obsolete = [
			...state.persistedResources,
		].filter(([uid, previous]) => resources.get(uid)?.type !== previous.type);
		const deletes = (yield* Effect.forEach(obsolete, ([uid, previous]) =>
			Effect.gen(function* () {
				const source = yield* state.paths.resourceFileFx({
					uid,
					type: previous.type,
				});
				return previous.type === "artwork" || previous.type === "image"
					? [
							source,
							yield* state.paths.resourcePackFileFx({
								uid,
								type: previous.type,
							}),
						]
					: [
							source,
						];
			}),
		)).flat();
		const collision = readPortablePathCollisionFn([
			...targets,
			...deletes,
		]);
		if (collision !== undefined)
			return yield* Effect.fail(
				new Error(
					`Studio resources ${JSON.stringify(collision.previous)} and ${JSON.stringify(collision.target)} collide on this filesystem.`,
				),
			);
		yield* withProjectLockFx(
			filesystemWrite,
			state.paths.root,
			Effect.gen(function* () {
				const writeBodyFx = (
					target: string,
					source: MemoryProjectResource["source"] | undefined,
				) =>
					match(source)
						.with(
							undefined,
							{
								url: P._,
							},
							() =>
								Effect.fail(
									new Error(
										`Native resource ${target} has no admitted file or bytes.`,
									),
								),
						)
						.with(
							{
								path: P.select(),
							},
							(path) =>
								path === target
									? Effect.void
									: filesystemWrite.replaceFileFx({
											lock: state.paths.lockFile,
											target,
											source: path,
											atomic: true,
										}),
						)
						.with(
							{
								resource: {
									bytes: P.select(),
								},
							},
							(bytes) =>
								filesystemWrite.replaceFileFx({
									lock: state.paths.lockFile,
									target,
									bytes,
									atomic: true,
								}),
						)
						.exhaustive();
				for (const resource of snapshot.project.resources) {
					const admitted = snapshot.sources.find(
						({ identity }) =>
							identity.resourceUid === resource.uid &&
							identity.version === resource.version,
					);
					if (state.persistedResources.get(resource.uid)?.version !== resource.version) {
						yield* writeBodyFx(
							yield* state.paths.resourceFileFx(resource),
							admitted?.source,
						);
						state.persistedResources.set(resource.uid, {
							type: resource.type,
							version: resource.version,
							packVersion: state.persistedResources.get(resource.uid)?.packVersion,
						});
					}
					if (resource.type === "artwork" || resource.type === "image") {
						if (resource.pack === undefined)
							return yield* Effect.fail(
								new Error(`Visual resource ${resource.uid} has no pack metadata.`),
							);
						if (
							state.persistedResources.get(resource.uid)?.packVersion !==
							resource.pack.version
						) {
							yield* writeBodyFx(
								yield* state.paths.resourcePackFileFx({
									uid: resource.uid,
									type: resource.type,
								}),
								admitted?.pack,
							);
							state.persistedResources.set(resource.uid, {
								type: resource.type,
								version: resource.version,
								packVersion: resource.pack.version,
							});
						}
					}
				}
				yield* persistSnapshotFx(
					serializeProjectSnapshotFn(snapshot.project, snapshot.notes),
					{
						writeFx: (bytes) =>
							Effect.gen(function* () {
								const temporary = `${state.paths.projectFile}.pending`;
								yield* filesystemWrite.replaceFileFx({
									lock: state.paths.lockFile,
									target: temporary,
									bytes,
								});
								yield* fileSystem.rename(temporary, state.paths.projectFile);
							}).pipe(
								Effect.onExit(() =>
									fileSystem.remove(`${state.paths.projectFile}.pending`, {
										force: true,
									}),
								),
							),
					},
				);
				for (const target of deletes)
					yield* filesystemWrite.removeFileFx({
						lock: state.paths.lockFile,
						target,
					});
				for (const [uid] of obsolete)
					if (!resources.has(uid)) state.persistedResources.delete(uid);
			}),
		);
	},
);
