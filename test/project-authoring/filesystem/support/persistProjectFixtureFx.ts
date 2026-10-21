import { Effect } from "effect";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameProjectManifestSchema } from "~/game-config-source/schema/GameProjectManifestSchema";
import type { ResourceSchema } from "~/game-config-resource/schema/ResourceSchema";
import type { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { createProjectPathsFx } from "~/project-authoring/fx/createProjectPathsFx";
import { persistFilesystemProjectSnapshotFx } from "~/project-authoring/fx/persistFilesystemProjectSnapshotFx";

export namespace persistProjectFixtureFx {
	export interface Files {
		readonly version: VersionPartsSchema.Type;
		readonly marker: GameProjectManifestSchema.Type;
		readonly config: GameConfigSchema.Type;
		readonly resources: ReadonlyArray<ResourceSchema.Type>;
		readonly notes?: ReadonlyArray<NoteSchema.Type>;
	}
}

/** Builds native source fixtures through the production single-target snapshot writer. */
export const persistProjectFixtureFx = Effect.fn("persistProjectFixtureFx")(function* ({
	root,
	next,
	previous,
}: {
	readonly root: string;
	readonly next: persistProjectFixtureFx.Files;
	readonly previous?: persistProjectFixtureFx.Files;
}) {
	const paths = yield* createProjectPathsFx(root);
	const filesystemWrite = yield* createFilesystemWriteFx();
	const projectId = next.config.meta.id;
	const versionFn = (revision: number, uid: string) => `fixture-${revision}-${uid}`;
	const project = {
		projectId,
		title: next.config.meta.title,
		version: next.version,
		createdAtMs: next.marker.revision,
		updatedAtMs: next.marker.revision,
		revision: next.marker.revision,
		config: prepareGameConfigFn(next.config),
		resources: next.resources.map(({ uid, type, bytes }) => ({
			uid,
			type,
			title: uid,
			size: bytes.byteLength,
			version: versionFn(next.marker.revision, uid),
			pack:
				type === "artwork" || type === "image"
					? {
							size: bytes.byteLength,
							version: `${versionFn(next.marker.revision, uid)}-pack`,
						}
					: undefined,
		})),
	};
	yield* persistFilesystemProjectSnapshotFx({
		filesystemWrite,
		snapshot: {
			project,
			notes: next.notes ?? [],
			sources: next.resources.map((resource) => ({
				identity: {
					projectId,
					resourceUid: resource.uid,
					version: versionFn(next.marker.revision, resource.uid),
				},
				source: {
					resource,
				},
				pack:
					resource.type === "artwork" || resource.type === "image"
						? {
								resource,
							}
						: undefined,
			})),
		},
		state: {
			paths,
			catalog: {
				root: paths.root,
				ownership: "external",
				createdAtMs: next.marker.revision,
			},
			persistedResources: new Map(
				(previous?.resources ?? []).map(({ uid, type }) => [
					uid,
					{
						type,
						version: versionFn(previous?.marker.revision ?? 0, uid),
						packVersion:
							type === "artwork" || type === "image"
								? `${versionFn(previous?.marker.revision ?? 0, uid)}-pack`
								: undefined,
					},
				]),
			),
		},
	});
});
