import { Effect } from "effect";
import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import { normalizeGameConfigFn } from "~/game-config/fn/normalizeGameConfigFn";
import { encodeGameProjectFileStemFn } from "~/game-directory/fn/encodeGameProjectFileStemFn";
import { readPortablePathCollisionFn } from "~/game-directory/fn/readPortablePathCollisionFn";
import { saveDirectoryFx } from "~studio/browser/fx/saveDirectoryFx";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";
import { serializeProjectSnapshotFn } from "~studio/project-authoring/fn/serializeProjectSnapshotFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";

export namespace exportStudioProjectFx {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
		readonly directory: FileSystemDirectoryHandle;
		readonly signal: AbortSignal;
		readonly isCurrentFn: () => boolean;
		readonly onProgressFn: (progress: saveDirectoryFx.Progress) => void;
	}
}

const readSnapshotKeyFn = (project: ProjectPayloadSchema.Type, notes: readonly NoteSchema.Type[]) =>
	JSON.stringify({
		snapshot: serializeProjectSnapshotFn(project, notes),
		resources: project.resources,
	});

/**
 * Captures the complete authored source; the browser writer owns streaming and directory settlement.
 *
 * Export backs up unfinished work: it checks source shape, paths, lengths and snapshot consistency,
 * but gameplay errors never block it. It keeps every Note, original, visual pack and Music/SFX
 * body (including unused tracks) at their typed paths with exact bytes, without compilation.
 * Runtime paths, media URLs, credentials, `.git`, prior `build/` output and unrelated files never
 * enter it. The result reopens in Studio; a Build Save as result imports into Game.
 */
export const exportStudioProjectFx = Effect.fn("exportStudioProjectFx")(function* ({
	project,
	directory,
	signal,
	isCurrentFn,
	onProgressFn,
}: exportStudioProjectFx.Props) {
	const repository = yield* ProjectRepository;
	const urls = yield* ProjectResourceUrls;
	yield* Effect.try({
		try: () => signal.throwIfAborted(),
		catch: (cause) => cause,
	});
	yield* Effect.sync(() =>
		onProgressFn({
			completed: 0,
			total: 0,
		}),
	);

	yield* saveDirectoryFx({
		directory,
		prefix: `${encodeGameProjectFileStemFn(project.projectId)}-export`,
		signal,
		onProgressFn,
		prepareFx: Effect.gen(function* () {
			const current = yield* repository.readProjectFx(project.projectId);
			if (current === null || current.revision !== project.revision)
				return yield* Effect.fail(new Error("The project changed. Start a new export."));
			const notes = yield* repository.listNotesFx(project.projectId);
			const source = yield* Effect.try(() =>
				ProjectSchema.parse(serializeProjectSnapshotFn(project, notes)),
			);
			source.config = normalizeGameConfigFn(source.config);
			const snapshotKey = readSnapshotKeyFn(project, notes);
			const assertCurrentFx = Effect.gen(function* () {
				yield* Effect.try({
					try: () => signal.throwIfAborted(),
					catch: (cause) => cause,
				});
				const current = yield* repository.readProjectFx(project.projectId);
				const currentNotes = yield* repository.listNotesFx(project.projectId);
				if (
					!isCurrentFn() ||
					current === null ||
					readSnapshotKeyFn(current, currentNotes) !== snapshotKey
				)
					return yield* Effect.fail(
						new Error("The project changed. Start a new export."),
					);
			});
			const session = yield* urls.openSessionFx(project.projectId);
			const files: saveDirectoryFx.File[] = [];
			for (const resource of project.resources) {
				const visual = resource.type === "artwork" || resource.type === "image";
				const originalUrl = yield* Effect.try({
					try: () =>
						session.readUrlFn({
							projectId: project.projectId,
							resourceUid: resource.uid,
							version: resource.version,
						}),
					catch: (cause) => cause,
				});
				files.push({
					path: `${resource.type}/${resource.uid}.${readResourceExtensionFn(resource.type)}`,
					size: resource.size,
					url: originalUrl,
				});
				if (visual) {
					if (resource.pack === undefined)
						return yield* Effect.fail(
							new Error(`Resource ${resource.uid} has no prepared body.`),
						);
					const packVersion = resource.pack.version;
					const packUrl = yield* Effect.try({
						try: () =>
							session.readUrlFn({
								projectId: project.projectId,
								resourceUid: resource.uid,
								version: packVersion,
								body: "pack",
							}),
						catch: (cause) => cause,
					});
					files.push({
						path: `${resource.type}/${resource.uid}.pack.avif`,
						size: resource.pack.size,
						url: packUrl,
					});
				}
			}
			const collision = readPortablePathCollisionFn(files.map(({ path }) => path));
			if (collision !== undefined)
				return yield* Effect.fail(
					new Error(
						`Resource filenames ${collision.previous} and ${collision.target} collide.`,
					),
				);
			const bytes = new TextEncoder().encode(JSON.stringify(source));
			return {
				files,
				manifest: {
					path: "project.json",
					contentFn: () => bytes,
				},
				assertCurrentFx,
			};
		}),
	});
});
