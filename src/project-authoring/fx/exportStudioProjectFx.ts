import { Effect } from "effect";
import { saveDirectoryFx } from "~/browser/fx/saveDirectoryFx";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
import { readPortableProjectFileCollisionFn } from "~/project-authoring/fn/readPortableProjectFileCollisionFn";
import { serializeProjectSnapshotFn } from "~/project-authoring/fn/serializeProjectSnapshotFn";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";

export namespace exportStudioProjectFx {
	export interface Progress {
		readonly phase: "validating" | "saving";
		readonly completed: number;
		readonly total: number;
		readonly file?: string;
	}
	export interface Result {
		readonly directory: string;
		readonly files: number;
		readonly revision: number;
	}
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
		readonly directory: FileSystemDirectoryHandle;
		readonly signal: AbortSignal;
		readonly isCurrentFn: () => boolean;
		readonly onProgressFn: (progress: Progress) => void;
		readonly fetchFn?: typeof fetch;
	}
}

const readSnapshotKeyFn = (project: ProjectPayloadSchema.Type, notes: readonly NoteSchema.Type[]) =>
	JSON.stringify({
		snapshot: serializeProjectSnapshotFn(project, notes),
		resources: project.resources,
	});

/** Captures the complete authored source; the browser writer owns streaming and directory settlement. */
export const exportStudioProjectFx = Effect.fn("exportStudioProjectFx")(function* ({
	project,
	directory,
	signal,
	isCurrentFn,
	onProgressFn,
	fetchFn,
}: exportStudioProjectFx.Props) {
	const repository = yield* ProjectRepository;
	const urls = yield* ProjectResourceUrls;
	yield* Effect.try({
		try: () => signal.throwIfAborted(),
		catch: (cause) => cause,
	});
	yield* Effect.sync(() =>
		onProgressFn({
			phase: "validating",
			completed: 0,
			total: 0,
		}),
	);

	const result = yield* saveDirectoryFx({
		directory,
		prefix: `${encodeGameProjectFileStemFn(project.projectId)}-export`,
		signal,
		fetchFn,
		onProgressFn: (progress) =>
			onProgressFn({
				...progress,
				phase: "saving",
			}),
		prepareFx: Effect.gen(function* () {
			const notes = yield* repository.listNotesFx(project.projectId);
			const source = yield* Effect.try(() =>
				ProjectSchema.parse(serializeProjectSnapshotFn(project, notes)),
			);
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
			const session = yield* urls.openSessionFx;
			const files: saveDirectoryFx.File[] = [];
			for (const resource of project.resources) {
				const visual = resource.type === "artwork" || resource.type === "image";
				const originalUrl = yield* Effect.try({
					try: () =>
						session.readUrlFn({
							projectId: project.projectId,
							resourceUid: resource.uid,
							version: resource.version,
							download: true,
						}),
					catch: (cause) => cause,
				});
				files.push({
					path: `${resource.type}/${resource.uid}.${visual ? "avif" : "ogg"}`,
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
								download: true,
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
			const collision = readPortableProjectFileCollisionFn(files.map(({ path }) => path));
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
	return {
		...result,
		revision: project.revision,
	} satisfies exportStudioProjectFx.Result;
});
