import { Effect } from "effect";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import type { ResourceSchema } from "~studio/game-config-resource/schema/ResourceSchema";
import type { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { createProjectPathsFx } from "~studio/project-authoring/fx/createProjectPathsFx";
import { persistFilesystemProjectSnapshotFx } from "~studio/project-authoring/fx/persistFilesystemProjectSnapshotFx";

export namespace persistProjectFixtureFx {
	export interface Files {
		readonly version: VersionPartsSchema.Type;
		readonly revision: ProjectSchema.Type["revision"];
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
	const versionFn = (revision: number, uid: number) => `fixture-${revision}-${uid}`;
	const project = {
		projectId,
		title: next.config.meta.title,
		version: next.version,
		createdAtMs: next.revision,
		updatedAtMs: next.revision,
		revision: next.revision,
		config: prepareGameConfigFn(next.config),
		resources: next.resources.map(({ uid, type, bytes }) => ({
			uid,
			type,
			title: String(uid),
			size: bytes.byteLength,
			version: versionFn(next.revision, uid),
			pack:
				type === "artwork" || type === "image"
					? {
							size: bytes.byteLength,
							version: `${versionFn(next.revision, uid)}-pack`,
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
					version: versionFn(next.revision, resource.uid),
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
				createdAtMs: next.revision,
			},
			persistedResources: new Map(
				(previous?.resources ?? []).map(({ uid, type }) => [
					uid,
					{
						type,
						version: versionFn(previous?.revision ?? 0, uid),
						packVersion:
							type === "artwork" || type === "image"
								? `${versionFn(previous?.revision ?? 0, uid)}-pack`
								: undefined,
					},
				]),
			),
		},
	});
});
