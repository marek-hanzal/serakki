import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Clock, Effect, Random } from "effect";
import { expect, it } from "vitest";

import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

import type { MemoryProjectResource } from "~/project-resource/type/MemoryProjectResource";

const project: ProjectPayloadSchema.Type = {
	projectId: editorTestPayload.config.meta.id,
	title: editorTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 2,
	revision: 2,
	config: prepareGameConfigFn(editorTestPayload.config),
	resources: editorTestResources,
};
const resourceSeeds = (): MemoryProjectResource[] =>
	editorTestPayload.resources.map((resource) => ({
		identity: {
			projectId: project.projectId,
			resourceUid: resource.uid,
			version: "1",
		},
		source: {
			resource: structuredClone(resource),
		},
	}));

it("detaches admitted project, notes and resource bodies from every caller-owned seed and read result", async () => {
	const seed = structuredClone(project);
	const resources = resourceSeeds();
	const note = {
		noteId: "note",
		projectId: seed.projectId,
		content: "Keep this",
		itemUids: [
			"water",
		],
		resourceUids: [
			"hero",
		],
		createdAtMs: 1,
		updatedAtMs: 1,
	};
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [
				seed,
			],
			notes: [
				note,
			],
			resources,
		}),
	);
	seed.config.meta.title = "Mutated";
	seed.config.itemById.get("water")!.title = "Mutated";
	note.itemUids.length = 0;
	const source = resources[0]?.source;
	if (source === undefined || !("resource" in source)) throw new Error("Expected bytes source");
	const firstByte = source.resource.bytes[0];
	source.resource.bytes[0] = 0;
	const first = await Effect.runPromise(repository.readProjectFx(project.projectId));
	if (first === null) throw new Error("Missing project");
	first.config.itemById.get("water")!.title = "Mutated again";
	first.version.major = 123;
	const listed = await Effect.runPromise(repository.listProjectsFx);
	const candidate = listed[0];
	if (candidate?.type !== "valid") throw new Error("Missing project candidate");
	candidate.project.version.major = 123;
	const firstNotes = await Effect.runPromise(repository.listNotesFx(project.projectId));
	firstNotes[0]?.itemUids.splice(0);
	const snapshot = repository.readResourcesFn();
	const bytes = snapshot[0]?.source;
	if (bytes === undefined || !("resource" in bytes)) throw new Error("Expected read bytes");
	expect(bytes.resource.bytes[0]).toBe(firstByte);
	bytes.resource.bytes[0] = 99;
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	expect(await Effect.runPromise(repository.listNotesFx(project.projectId))).toEqual([
		{
			...note,
			itemUids: [
				"water",
			],
		},
	]);
	const fresh = repository.readResourcesFn()[0]?.source;
	if (fresh === undefined || !("resource" in fresh)) throw new Error("Expected fresh bytes");
	expect(fresh.resource.bytes[0]).toBe(firstByte);
});

it("rejects duplicate identities and incomplete resource or note admission instead of creating a broken repository", async () => {
	const cases: createMemoryProjectRepositoryFx.Props[] = [
		{
			projects: [
				project,
			],
			resources: [],
		},
		{
			projects: [
				project,
				project,
			],
			resources: resourceSeeds(),
		},
		{
			projects: [
				{
					...project,
					projectId: "wrong",
				},
			],
			resources: resourceSeeds(),
		},
		{
			projects: [
				{
					...project,
					config: {
						...project.config,
						itemById: new Map([
							[
								"wrong",
								editorTestPayload.config.items.water!,
							],
						]),
					},
				},
			],
			resources: resourceSeeds(),
		},
		{
			projects: [
				project,
			],
			resources: [
				...resourceSeeds(),
				resourceSeeds()[0]!,
			],
		},
		{
			projects: [
				project,
			],
			resources: resourceSeeds(),
			notes: [
				{
					noteId: "note",
					projectId: project.projectId,
					content: "Invalid link",
					itemUids: [
						"missing",
					],
					resourceUids: [],
					createdAtMs: 2,
					updatedAtMs: 2,
				},
			],
		},
		{
			projects: [
				project,
			],
			resources: resourceSeeds(),
			notes: [
				{
					noteId: "note",
					projectId: project.projectId,
					content: "Invalid time",
					itemUids: [],
					resourceUids: [],
					createdAtMs: 2,
					updatedAtMs: 1,
				},
			],
		},
	];
	for (const candidate of cases) {
		const result = await Effect.runPromise(
			createMemoryProjectRepositoryFx(candidate).pipe(Effect.result),
		);
		expect(result._tag).toBe("Failure");
	}
});

it("captures construction Clock and Random even when repository methods execute under another caller Context", async () => {
	await Effect.runPromise(
		Effect.gen(function* () {
			const clock = yield* Clock.Clock;
			const completeClock = {
				currentTimeNanosUnsafe: () => clock.currentTimeNanosUnsafe(),
				currentTimeNanos: clock.currentTimeNanos,
				monotonicTimeNanosUnsafe: () => clock.monotonicTimeNanosUnsafe(),
				monotonicTimeNanos: clock.monotonicTimeNanos,
				sleep: clock.sleep.bind(clock),
			};
			const hostClock = {
				...completeClock,
				currentTimeMillisUnsafe: () => 10,
				currentTimeMillis: Effect.succeed(10),
			};
			const repository = yield* createMemoryProjectRepositoryFx({
				projects: [],
			}).pipe(
				Effect.provideService(Clock.Clock, hostClock),
				Effect.provideService(Random.Random, {
					nextIntUnsafe: () => 7,
					nextDoubleUnsafe: () => 0,
				}),
			);
			const created = yield* repository
				.createProjectFx({
					version: {
						major: 1,
						minor: 0,
					},
					config: editorTestPayload.config,
					resources: editorTestPayload.resources,
				})
				.pipe(
					Effect.provideService(Clock.Clock, {
						...completeClock,
						currentTimeMillisUnsafe: () => 100,
						currentTimeMillis: Effect.succeed(100),
					}),
					Effect.provideService(Random.Random, {
						nextIntUnsafe: () => 99,
						nextDoubleUnsafe: () => 1,
					}),
				);
			expect(created.createdAtMs).toBe(10);
			expect(created.resources.every(({ version }) => version.startsWith("memory-7-"))).toBe(
				true,
			);
		}),
	);
});
