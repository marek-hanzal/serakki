import { Effect } from "effect";
import { onTestFinished, vi } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { exportStudioProjectFx } from "~studio/project-authoring/fx/exportStudioProjectFx";
import type { saveDirectoryFx } from "~studio/browser/fx/saveDirectoryFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import {
	studioTestConfig,
	StudioTestUids as U,
} from "~test/project-authoring/support/studioTestPayload";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";
import { createDirectoryHarnessFn } from "~test/browser/fx/saveDirectoryFx.test/createDirectoryHarnessFn";

export const ExportTestUids = {
	missingHero: 7001,
	hero: 7002,
	music: 7003,
	sfx: 7004,
	note: 7005,
	changedSpace: 7006,
} as const;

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
				hero: ExportTestUids.missingHero,
			},
		}),
		resources: [
			{
				uid: ExportTestUids.hero,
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
				uid: U.waterArtwork,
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
				uid: ExportTestUids.music,
				title: "Unused Music",
				type: "music",
				size: 2,
				version: "music-original",
			},
			{
				uid: ExportTestUids.sfx,
				title: "Click",
				type: "sfx",
				size: 1,
				version: "sfx-original",
			},
		],
	};
	const notes: readonly NoteSchema.Type[] = [
		{
			noteId: ExportTestUids.note,
			projectId: project.projectId,
			content: "Authoring plans",
			itemUids: [
				U.water,
			],
			resourceUids: [
				ExportTestUids.hero,
			],
			createdAtMs: 1,
			updatedAtMs: 1,
		},
	];
	const fs = createDirectoryHarnessFn();
	const state = Object.assign(fs.state, {
		current: project,
		notes,
		awaitIdleFx: Effect.void,
		released: false,
	});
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
		openSessionFx: () =>
			Effect.acquireRelease(
				Effect.succeed({
					readUrlFn: (identity: ProjectResourceUrls.Identity) => {
						identities.push(identity);
						return {
							key: String(identity.resourceUid),
							useFx: <A, E, R>(consumeFx: (url: string) => Effect.Effect<A, E, R>) =>
								consumeFx(
									`https://private.invalid/${identity.version}?token=signed-token`,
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
	const progress: saveDirectoryFx.Progress[] = [];
	const fetchFn = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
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
					fs.events.push("cancel response");
				},
			}),
		);
	});
	onTestFinished(() => {
		fetchFn.mockRestore();
	});
	return {
		bodies,
		project,
		state,
		files: fs.files,
		events: fs.events,
		children: fs.children,
		previous: fs.previous,
		removals: fs.removals,
		identities,
		listNotesFx,
		awaitIdleFx,
		controller,
		progress,
		runFx: exportStudioProjectFx({
			project,
			directory: fs.directory,
			signal: controller.signal,
			isCurrentFn: () => true,
			onProgressFn: (value) => {
				progress.push(value);
			},
		}).pipe(
			Effect.provideService(ProjectRepository, repository),
			Effect.provideService(ProjectResourceUrls, urls),
		),
	};
};
