import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import { EditItemInputSchema } from "~/authoring-mcp/schema/EditItemInputSchema";
import { editItemFx } from "~/authoring-mcp/fx/editItemFx";
import { parseToolInputJsonFx } from "~/authoring-mcp/fx/parseToolInputJsonFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";

let closeFn: (() => Promise<void>) | undefined;
afterEach(async () => {
	await closeFn?.();
	closeFn = undefined;
});

it("clears optional item capabilities without resetting omitted defaults or accepting a stale write", async () => {
	const harness = await createProjectTestHarness("serakki-item-clear-");
	closeFn = harness.close;
	const repository = await harness.openRepository();
	const initial = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestPayload.config,
			resources: [
				...studioTestPayload.resources,
				{
					uid: "music:assigned",
					type: "music",
					bytes: createTestOggOpusBytesFn(),
				},
			],
		}),
	);
	await Effect.runPromise(
		repository.upsertItemFx({
			projectId: initial.projectId,
			expectedRevision: initial.revision,
			item: {
				...initial.config.itemById.get("water")!,
				music: "music:assigned",
				interval: [
					{
						uid: "phase",
						intervalMs: 1000,
						type: "sequence",
						outcome: [],
					},
				],
				production: {
					maxQueueSize: 7,
					lines: [],
				},
				ui: "production",
			},
		}),
	);
	const project = await Effect.runPromise(repository.readProjectFx(initial.projectId));
	if (project === null) throw new Error("Expected saved project.");
	const notifyProjectChangedFn = vi.fn();
	const input = await Effect.runPromise(
		parseToolInputJsonFx(
			JSON.stringify({
				itemUid: "water",
				token: "accepted-snapshot",
				patch: {
					music: null,
					interval: null,
					title: "Renamed",
				},
			}),
			EditItemInputSchema,
		),
	);
	await Effect.runPromise(
		editItemFx({
			input,
			project,
			notifyProjectChangedFn,
		}).pipe(Effect.provideService(ProjectRepository, repository)),
	);
	const saved = await Effect.runPromise(repository.readProjectFx(initial.projectId));
	if (saved === null) throw new Error("Expected edited project.");
	const {
		music: _music,
		interval: _interval,
		...expected
	} = project.config.itemById.get("water")!;
	expect(saved.config.itemById.get("water")).toEqual({
		...expected,
		title: "Renamed",
	});
	expect(Object.hasOwn(saved.config.itemById.get("water")!, "music")).toBe(false);
	expect(Object.hasOwn(saved.config.itemById.get("water")!, "interval")).toBe(false);
	expect(notifyProjectChangedFn).toHaveBeenCalledExactlyOnceWith(project.projectId);
	await expect(
		Effect.runPromise(
			editItemFx({
				input,
				project,
				notifyProjectChangedFn,
			}).pipe(Effect.provideService(ProjectRepository, repository)),
		),
	).rejects.toThrow("changed from revision");

	expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision).toBe(
		saved.revision,
	);
	expect(notifyProjectChangedFn).toHaveBeenCalledOnce();
});
