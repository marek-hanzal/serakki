import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import { EditItemInputSchema } from "~studio/authoring-mcp/schema/EditItemInputSchema";
import { editItemFx } from "~studio/authoring-mcp/fx/editItemFx";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";
import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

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
			resources: studioTestPayload.resources,
		}),
	);
	await Effect.runPromise(
		repository.upsertItemFx({
			projectId: initial.projectId,
			expectedRevision: initial.revision,
			item: {
				...initial.config.itemById.get(U.water)!,
				interval: [
					{
						uid: 6001,
						intervalMs: 1000,
						type: "sequence",
						outcome: [],
					},
				],
				production: {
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
				itemUid: U.water,
				token: "accepted-snapshot",
				patch: {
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
	const { interval: _interval, ...expected } = project.config.itemById.get(U.water)!;
	expect(saved.config.itemById.get(U.water)).toEqual({
		...expected,
		title: "Renamed",
	});
	expect(Object.hasOwn(saved.config.itemById.get(U.water)!, "interval")).toBe(false);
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
