import { Effect } from "effect";
import { admitSerakkiVersionFx } from "~/application-version/fx/admitSerakkiVersionFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { assertUniqueLineUidsFx } from "~/project-authoring/fx/assertUniqueLineUidsFx";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
import type { MemoryProjectResource } from "~/project-resource/type/MemoryProjectResource";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { readPortableProjectFileCollisionFn } from "~/project-authoring/fn/readPortableProjectFileCollisionFn";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

export namespace readRemoteProjectFx {
	/** Preloaded values belong only to the caller's current discovery operation. */
	export interface Source {
		readonly snapshot?: ProjectSchema.Type;
		readonly inventory?: readonly RemoteFileSystem.File[];
	}
	export interface Project {
		readonly root: string;
		readonly project: ProjectPayloadSchema.Type;
		readonly notes: readonly NoteSchema.Type[];
		readonly sources: readonly MemoryProjectResource[];
	}
}

/** Admits one portable snapshot; media metadata stays lazy and bodies remain unopened. */
export const readRemoteProjectFx = Effect.fn("readRemoteProjectFx")(function* (
	fileSystem: RemoteFileSystem,
	root: string,
	provided?: readRemoteProjectFx.Source,
) {
	const snapshot =
		provided?.snapshot ??
		(yield* fileSystem.readFx(`${root}project.json`).pipe(
			Effect.flatMap((bytes) =>
				Effect.try(() => {
					if (bytes === null) throw new Error(`Project ${root}project.json is missing.`);
					return ProjectSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
				}),
			),
		));
	yield* admitSerakkiVersionFx("Studio project", snapshot.serakki);
	const inventory = provided?.inventory ?? (yield* fileSystem.listFx(root));
	const paths = snapshot.resources.map(
		(resource) =>
			`${root}${resource.type}/${resource.uid}${resource.type === "artwork" || resource.type === "image" ? ".avif" : ".ogg"}`,
	);
	const collision = readPortableProjectFileCollisionFn([
		...paths,
		...snapshot.resources
			.filter(({ type }) => type === "artwork" || type === "image")
			.map(({ uid, type }) => `${root}${type}/${uid}.pack.avif`),
	]);
	if (collision !== undefined)
		return yield* Effect.fail(
			new Error(
				`Resource files ${JSON.stringify(collision.previous)} and ${JSON.stringify(collision.target)} collide.`,
			),
		);
	const resources = yield* Effect.forEach(snapshot.resources, (resource, index) =>
		Effect.gen(function* () {
			const entry = inventory.find(({ path }) => path === paths[index]);
			if (entry === undefined)
				return yield* Effect.fail(new Error(`Resource ${paths[index]} is missing.`));
			let pack: ProjectResourceSchema.Type["pack"];
			if (resource.type === "artwork" || resource.type === "image") {
				const packPath = `${root}${resource.type}/${resource.uid}.pack.avif`;
				const packEntry = inventory.find(({ path }) => path === packPath);
				if (packEntry === undefined)
					return yield* Effect.fail(new Error(`Resource ${packPath} is missing.`));
				pack = {
					size: packEntry.size,
					version: `${packEntry.size}:${packEntry.modifiedAtMs}:${packEntry.etag ?? ""}`,
				};
			}
			return {
				...resource,
				size: entry.size,
				version: `${entry.size}:${entry.modifiedAtMs}:${entry.etag ?? ""}`,
				pack,
			};
		}),
	);
	const project = yield* Effect.try(() =>
		ProjectPayloadSchema.parse({
			projectId: snapshot.config.meta.id,
			title: snapshot.config.meta.title,
			version: snapshot.version,
			createdAtMs: snapshot.revision,
			updatedAtMs: snapshot.revision,
			revision: snapshot.revision,
			config: snapshot.config,
			resources,
		}),
	);
	yield* assertUniqueLineUidsFx(prepareGameConfigFn(snapshot.config), "read-project");
	const notes = Object.entries(snapshot.notes)
		.map(([noteId, note]) => ({
			noteId,
			projectId: project.projectId,
			...note,
		}))
		.sort(
			(left, right) =>
				right.updatedAtMs - left.updatedAtMs || right.noteId.localeCompare(left.noteId),
		);
	const sources = yield* Effect.forEach(resources, (resource, index) =>
		Effect.gen(function* () {
			const path = paths[index];
			const url = yield* fileSystem.urlFx(path, resource.version);
			const download =
				fileSystem.downloadUrlFx === undefined
					? undefined
					: yield* fileSystem.downloadUrlFx(
							path,
							resource.version,
							inventory.find((entry) => entry.path === path)?.etag,
						);
			const packPath = `${root}${resource.type}/${resource.uid}.pack.avif`;
			const pack =
				resource.pack === undefined
					? undefined
					: {
							url: yield* fileSystem.urlFx(packPath, resource.pack.version),
							download:
								fileSystem.downloadUrlFx === undefined
									? undefined
									: yield* fileSystem.downloadUrlFx(
											packPath,
											resource.pack.version,
											inventory.find((entry) => entry.path === packPath)
												?.etag,
										),
						};
			return {
				identity: {
					projectId: project.projectId,
					resourceUid: resource.uid,
					version: resource.version,
				},
				source: {
					url,
					download,
				},
				pack,
			} satisfies MemoryProjectResource;
		}),
	);
	return {
		root,
		project,
		notes,
		sources,
	} satisfies readRemoteProjectFx.Project;
});
