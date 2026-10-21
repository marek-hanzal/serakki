import { Effect, FileSystem } from "effect";

import type { FilesystemWrite } from "~/filesystem-write/service/FilesystemWrite";
import type { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { serializeProjectSnapshotFn } from "~/project-authoring/fn/serializeProjectSnapshotFn";
import { persistSnapshotFx } from "~/snapshot-persistence/fx/persistSnapshotFx";
import type { ProjectState } from "~/project-authoring/type/ProjectState";
import { withProjectLockFx } from "~/project-authoring/fx/withProjectLockFx";
import { readPortableProjectFileCollisionFn } from "~/project-authoring/fn/readPortableProjectFileCollisionFn";

/** A single filesystem target: changed media first, atomic project snapshot, then obsolete media. */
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
		const targets = yield* Effect.forEach(snapshot.project.resources, (resource) =>
			state.paths.resourceFileFx(resource),
		);
		const resources = new Map(
			snapshot.project.resources.map((resource) => [
				resource.uid,
				resource,
			]),
		);
		const obsolete = [
			...state.persistedResources,
		].filter(([uid, previous]) => resources.get(uid)?.type !== previous.type);
		const deletes = yield* Effect.forEach(obsolete, ([uid, previous]) =>
			state.paths.resourceFileFx({
				uid,
				type: previous.type,
			}),
		);
		const collision = readPortableProjectFileCollisionFn([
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
				for (const resource of snapshot.project.resources) {
					if (state.persistedResources.get(resource.uid)?.version === resource.version)
						continue;
					const target = yield* state.paths.resourceFileFx(resource);
					const source = snapshot.sources.find(
						({ identity }) =>
							identity.resourceUid === resource.uid &&
							identity.version === resource.version,
					)?.source;
					if (source === undefined || "url" in source)
						return yield* Effect.fail(
							new Error(
								`Native resource ${resource.uid} has no admitted file or bytes.`,
							),
						);
					if ("path" in source) {
						if (source.path !== target)
							yield* filesystemWrite.replaceFileFx({
								lock: state.paths.lockFile,
								target,
								source: source.path,
							});
					} else
						yield* filesystemWrite.replaceFileFx({
							lock: state.paths.lockFile,
							target,
							bytes: source.resource.bytes,
						});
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
								Effect.ensuring(
									fileSystem
										.remove(`${state.paths.projectFile}.pending`, {
											force: true,
										})
										.pipe(Effect.ignore),
								),
							),
					},
				);
				for (const target of deletes)
					yield* filesystemWrite.removeFileFx({
						lock: state.paths.lockFile,
						target,
					});
				state.persistedResources.clear();
				for (const resource of snapshot.project.resources)
					state.persistedResources.set(resource.uid, {
						type: resource.type,
						version: resource.version,
					});
			}),
		);
	},
);
