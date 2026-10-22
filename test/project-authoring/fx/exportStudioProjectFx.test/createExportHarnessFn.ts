import { Effect } from "effect";
import { vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { exportStudioProjectFx } from "~/project-authoring/fx/exportStudioProjectFx";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";

export const createExportHarnessFn = () => {
	const bodies = new Map([
		[
			"hero-original",
			Uint8Array.of(11, 12),
		],
		[
			"hero-prepared",
			Uint8Array.of(1, 2, 3, 4),
		],
		[
			"water-original",
			Uint8Array.of(15, 16),
		],
		[
			"water-prepared",
			Uint8Array.of(5, 6, 7),
		],
		[
			"music-original",
			Uint8Array.of(8, 9),
		],
		[
			"sfx-original",
			Uint8Array.of(10),
		],
	]);
	const project: ProjectPayloadSchema.Type = {
		projectId: "studio-test",
		title: "Studio test",
		revision: 3,
		version: {
			major: 2,
			minor: 1,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		config: prepareGameConfigFn({
			...studioTestConfig,
			resources: {
				hero: "missing-hero",
			},
		}),
		resources: [
			{
				uid: "Hero Portrait",
				title: "Hero",
				type: "image",
				size: 2,
				version: "hero-original",
				pack: {
					size: 4,
					version: "hero-prepared",
				},
			},
			{
				uid: "item-water",
				title: "Water",
				type: "artwork",
				size: 2,
				version: "water-original",
				pack: {
					size: 3,
					version: "water-prepared",
				},
			},
			{
				uid: "unused-music",
				title: "Unused Music",
				type: "music",
				size: 2,
				version: "music-original",
			},
			{
				uid: "click",
				title: "Click",
				type: "sfx",
				size: 1,
				version: "sfx-original",
			},
		],
	};
	const notes: readonly NoteSchema.Type[] = [
		{
			noteId: "private-note",
			projectId: project.projectId,
			content: "Authoring plans",
			itemUids: [
				"water",
			],
			resourceUids: [
				"Hero Portrait",
			],
			createdAtMs: 1,
			updatedAtMs: 1,
		},
	];
	const state = {
		current: project,
		notes,
		awaitIdleFx: Effect.void,
		signFx: Effect.void,
		onCreateWritableFn: () => {},
		onWriteFn: (_file: string) => {},
		onCloseFn: (_file: string) => {},
		onRemoveFn: () => {},
		onAbortFn: () => {},
		released: false,
	};
	const events: string[] = [];
	const files = new Map<string, Uint8Array>();
	const children = new Map<string, FileSystemDirectoryHandle>();
	const removals = vi.fn(async (name: string) => {
		state.onRemoveFn();
		children.delete(name);
	});
	const createDirectoryFn = (
		name: string,
		path: string | undefined,
		entries = new Map<string, FileSystemDirectoryHandle>(),
	): FileSystemDirectoryHandle => {
		const handle = {
			name,
			getDirectoryHandle: async (child: string, options?: FileSystemGetDirectoryOptions) => {
				const existing = entries.get(child);
				if (existing !== undefined) return existing;
				if (!options?.create) throw new DOMException("Missing directory", "NotFoundError");
				let childPath = "";
				if (path !== undefined) childPath = path === "" ? child : `${path}/${child}`;
				const created = createDirectoryFn(child, childPath);
				entries.set(child, created);
				return created;
			},
			removeEntry: removals,
			getFileHandle: async (name: string) => ({
				createWritable: async () => {
					state.onCreateWritableFn();
					const file = path === "" ? name : `${path}/${name}`;
					const chunks: number[] = [];
					const stream = new WritableStream<Uint8Array>({
						write(chunk) {
							chunks.push(...chunk);
							state.onWriteFn(file);
						},
						close() {
							files.set(file, new Uint8Array(chunks));
							events.push(`close ${file}`);
							state.onCloseFn(file);
						},
						abort() {
							events.push(`abort ${file}`);
							state.onAbortFn();
						},
					});
					return Object.assign(stream, {
						write: async (data: FileSystemWriteChunkType) => {
							if (!(data instanceof Uint8Array))
								throw new Error("Expected export bytes");
							const writer = stream.getWriter();
							try {
								await writer.write(data);
							} finally {
								writer.releaseLock();
							}
						},
					});
				},
			}),
		};
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: This native filesystem port implements the export's directory/file/writable methods with real Web Streams; unobserved native handle methods are unavailable headlessly.
		return handle as unknown as FileSystemDirectoryHandle;
	};
	const directory = createDirectoryFn("selected", undefined, children);
	const previous = createDirectoryFn("existing-export", "");
	children.set(previous.name, previous);
	const identities: ProjectResourceUrls.Identity[] = [];
	const listNotesFx = vi.fn(() => Effect.sync(() => state.notes));
	const awaitIdleFx = vi.fn(() => state.awaitIdleFx);
	const repository: ProjectRepository.Service = {
		...UnusedStudioProjectRepository,
		listNotesFx,
		awaitIdleFx: Effect.suspend(awaitIdleFx),
		readProjectFx: () => Effect.sync(() => state.current),
		createProjectFx: () => Effect.die("Unexpected create"),
		deleteItemFx: () => Effect.die("Unexpected delete"),
		listProjectsFx: Effect.die("Unexpected list"),
		replaceConfigFx: () => Effect.die("Unexpected replace"),
		replaceResourceFx: () => Effect.die("Unexpected replace"),
		upsertItemFx: () => Effect.die("Unexpected upsert"),
	};
	const urls: ProjectResourceUrls = {
		openSessionFx: Effect.acquireRelease(
			Effect.succeed({
				readUrlFn: (identity: ProjectResourceUrls.Identity) => {
					identities.push(identity);
					return {
						key: identity.resourceUid,
						etag: `"${identity.version}"`,
						useFx: <A, E, R>(consumeFx: (url: string) => Effect.Effect<A, E, R>) =>
							Effect.andThen(
								Effect.suspend(() => state.signFx),
								() =>
									consumeFx(
										`https://private.invalid/${identity.version}?token=signed-token`,
									),
							),
					};
				},
			}),
			() =>
				Effect.sync(() => {
					state.released = true;
				}),
		),
	};
	const controller = new AbortController();
	const progress: exportStudioProjectFx.Progress[] = [];
	const fetchFn = vi.fn<typeof fetch>(async (input) => {
		const version = new URL(String(input)).pathname.slice(1);
		const body = bodies.get(version);
		if (body === undefined) throw new Error(`Unexpected media ${version}`);
		return new Response(
			new ReadableStream<Uint8Array>({
				start(stream) {
					stream.enqueue(body.slice(0, 1));
					stream.enqueue(body.slice(1));
					stream.close();
				},
				cancel() {
					events.push("cancel response");
				},
			}),
		);
	});
	return {
		bodies,
		project,
		state,
		files,
		events,
		children,
		previous,
		removals,
		identities,
		listNotesFx,
		awaitIdleFx,
		controller,
		progress,
		fetchFn,
		runFx: exportStudioProjectFx({
			project,
			directory,
			signal: controller.signal,
			isCurrentFn: () => true,
			onProgressFn: (value) => {
				progress.push(value);
			},
			fetchFn,
		}).pipe(
			Effect.provideService(ProjectRepository, repository),
			Effect.provideService(ProjectResourceUrls, urls),
		),
	};
};
