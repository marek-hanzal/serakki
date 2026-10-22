import { Effect, Fiber, Random } from "effect";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
import { readPortableProjectFileCollisionFn } from "~/project-authoring/fn/readPortableProjectFileCollisionFn";
import { serializeProjectSnapshotFn } from "~/project-authoring/fn/serializeProjectSnapshotFn";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";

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

interface ExportResourceFile {
	readonly resource: ProjectResourceSchema.Type;
	readonly body: Pick<ProjectResourceSchema.Type, "size" | "version">;
	readonly pack: boolean;
	readonly name: string;
}

/** Owns the fetched body even when opening its destination fails before piping starts. */
const writeMediaFx = (props: {
	readonly response: Response;
	readonly directory: FileSystemDirectoryHandle;
	readonly file: string;
	readonly size: number;
	readonly signal: AbortSignal;
}) =>
	Effect.tryPromise({
		try: async () => {
			const { response, directory, file, size: expectedSize, signal } = props;
			let piping = false;
			try {
				if (!response.ok || response.body === null)
					throw new Error(`Could not download ${file} (HTTP ${response.status}).`);
				const handle = await directory.getFileHandle(file, {
					create: true,
				});
				const writable = await handle.createWritable();
				let size = 0;
				try {
					piping = true;
					await response.body
						.pipeThrough(
							new TransformStream<Uint8Array, Uint8Array>({
								transform(chunk, controller) {
									size += chunk.byteLength;
									if (size > expectedSize)
										throw new Error(`Resource ${file} changed size.`);
									controller.enqueue(chunk);
								},
							}),
						)
						.pipeTo(writable, {
							signal,
							preventClose: true,
							preventAbort: true,
						});
					if (size !== expectedSize) throw new Error(`Resource ${file} is incomplete.`);
					signal.throwIfAborted();
					await writable.close();
				} catch (cause) {
					try {
						await writable.abort();
					} catch (cleanup) {
						throw new AggregateError(
							[
								cause,
								cleanup,
							],
							`Could not abort ${file}.`,
						);
					}
					throw cause;
				}
			} finally {
				// Once piping starts, pipeTo owns source cancellation and waits for it to finish.
				if (!piping) await response.body?.cancel();
			}
		},
		catch: (cause) => cause,
	});

/** Exports one accepted portable project unchanged; project.json commits after all declared bodies. */
const saveStudioProjectFx = Effect.fn("saveStudioProjectFx")(function* ({
	project,
	directory,
	signal,
	isCurrentFn,
	onProgressFn,
	fetchFn = fetch,
}: exportStudioProjectFx.Props) {
	const repository = yield* ProjectRepository;
	const urls = yield* ProjectResourceUrls;
	yield* Effect.sync(() =>
		onProgressFn({
			phase: "validating",
			completed: 0,
			total: 0,
		}),
	);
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
			return yield* Effect.fail(new Error("The project changed. Start a new export."));
	});
	yield* assertCurrentFx;
	const files: ExportResourceFile[] = [];
	for (const resource of project.resources) {
		const visual = resource.type === "artwork" || resource.type === "image";
		files.push({
			resource,
			body: resource,
			pack: false,
			name: `${resource.uid}.${visual ? "avif" : "ogg"}`,
		});
		if (visual) {
			if (resource.pack === undefined)
				return yield* Effect.fail(
					new Error(`Resource ${resource.uid} has no prepared body.`),
				);
			files.push({
				resource,
				body: resource.pack,
				pack: true,
				name: `${resource.uid}.pack.avif`,
			});
		}
	}
	const collision = readPortableProjectFileCollisionFn(
		files.map(({ resource, name }) => `${resource.type}/${name}`),
	);
	if (collision !== undefined)
		return yield* Effect.fail(
			new Error(`Resource filenames ${collision.previous} and ${collision.target} collide.`),
		);
	const total = files.length + 1;
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const session = yield* urls.openSessionFx;
			const suffix = Math.abs(yield* Random.nextInt).toString(36);
			const name = `${encodeGameProjectFileStemFn(project.projectId)}-export-${suffix}`;
			// Never take ownership of an existing directory, including a previous incomplete export.
			let committed = false;
			const target = yield* Effect.acquireRelease(
				Effect.tryPromise({
					try: async () => {
						signal.throwIfAborted();
						try {
							await directory.getDirectoryHandle(name);
						} catch (cause) {
							if (cause instanceof DOMException && cause.name === "NotFoundError")
								return directory.getDirectoryHandle(name, {
									create: true,
								});
							throw cause;
						}
						throw new Error("The export folder already exists. Start a new export.");
					},
					catch: (cause) => cause,
				}),
				() =>
					committed
						? Effect.void
						: Effect.tryPromise(() =>
								directory.removeEntry(name, {
									recursive: true,
								}),
							).pipe(Effect.orDie),
			);
			let completed = 0;
			for (const { resource, body, pack, name: filename } of files) {
				yield* Effect.try({
					try: () => {
						signal.throwIfAborted();
						if (!isCurrentFn())
							throw new Error("The project changed. Start a new export.");
					},
					catch: (cause) => cause,
				});
				const file = `${resource.type}/${filename}`;
				const mediaDirectory = yield* Effect.tryPromise(() =>
					target.getDirectoryHandle(resource.type, {
						create: true,
					}),
				);
				const url = yield* Effect.try(() =>
					session.readUrlFn({
						projectId: project.projectId,
						resourceUid: resource.uid,
						version: body.version,
						...(pack
							? {
									body: "pack" as const,
								}
							: {}),
						download: true,
					}),
				);
				yield* Effect.sync(() =>
					onProgressFn({
						phase: "saving",
						completed,
						total,
						file,
					}),
				);
				yield* useMediaUrlFx(url, (location) =>
					Effect.gen(function* () {
						const response = yield* Effect.tryPromise({
							try: () => {
								signal.throwIfAborted();
								const etag = typeof url === "string" ? undefined : url.etag;
								return fetchFn(location, {
									credentials: "same-origin",
									cache: "no-store",
									signal,
									...(etag === undefined
										? {}
										: {
												headers: {
													"If-Match": etag,
												},
											}),
								});
							},
							catch: (cause) => cause,
						});
						return yield* writeMediaFx({
							response,
							directory: mediaDirectory,
							file: filename,
							size: body.size,
							signal,
						});
					}).pipe(Effect.uninterruptible),
				);
				completed += 1;
				yield* Effect.sync(() =>
					onProgressFn({
						phase: "saving",
						completed,
						total,
						file,
					}),
				);
			}
			const bytes = new TextEncoder().encode(JSON.stringify(source));
			yield* assertCurrentFx;
			yield* Effect.tryPromise({
				try: async () => {
					const handle = await target.getFileHandle("project.json", {
						create: true,
					});
					const writable = await handle.createWritable();
					try {
						await writable.write(bytes);
						signal.throwIfAborted();
						await writable.close();
					} catch (cause) {
						try {
							await writable.abort();
						} catch (cleanup) {
							throw new AggregateError(
								[
									cause,
									cleanup,
								],
								"Could not abort project.json.",
							);
						}
						throw cause;
					}
				},
				catch: (cause) => cause,
			}).pipe(Effect.uninterruptible);
			// Acceptance is synchronous with the final cancellation/snapshot check.
			yield* assertCurrentFx;
			yield* Effect.try({
				try: () => {
					signal.throwIfAborted();
					if (!isCurrentFn()) throw new Error("The project changed. Start a new export.");
					committed = true;
					onProgressFn({
						phase: "saving",
						completed: total,
						total,
						file: "project.json",
					});
				},
				catch: (cause) => cause,
			});
			return {
				directory: name,
				files: total,
				revision: project.revision,
			} satisfies exportStudioProjectFx.Result;
		}),
	);
});

/** Abort interrupts this export; joining its actual Exit preserves file and directory cleanup failures. */
export const exportStudioProjectFx = Effect.fn("exportStudioProjectFx")(
	(props: exportStudioProjectFx.Props) =>
		Effect.scoped(
			Effect.gen(function* () {
				const fiber = yield* Effect.forkScoped(saveStudioProjectFx(props));
				yield* Effect.acquireRelease(
					Effect.sync(() => {
						// AbortSignal is an imperative boundary; the parent still joins this exact fiber.
						const abortFn = () => fiber.interruptUnsafe();
						if (props.signal.aborted) abortFn();
						else
							props.signal.addEventListener("abort", abortFn, {
								once: true,
							});
						return abortFn;
					}),
					(abortFn) =>
						Effect.sync(() => props.signal.removeEventListener("abort", abortFn)),
				);
				return yield* Fiber.join(fiber);
			}),
		),
);
