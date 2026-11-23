import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import { ItemPatchSchema } from "~studio/item-authoring/schema/ItemPatchSchema";
import { patchItemsFx } from "~studio/item-authoring/fx/patchItemsFx";
import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import { replaceProjectItemFn } from "~test/project-authoring/support/replaceProjectItemFn";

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
		repository.replaceConfigFx(
			replaceProjectItemFn(initial, {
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
			}),
		),
	);
	const project = await Effect.runPromise(repository.readProjectFx(initial.projectId));
	if (project === null) throw new Error("Expected saved project.");
	const patchFx = patchItemsFx({
		project,
		revision: project.revision,
		items: [
			{
				itemUid: U.water,
				patch: ItemPatchSchema.parse({
					interval: null,
					title: "Renamed",
				}),
			},
		],
	}).pipe(Effect.provideService(ProjectRepository, repository));
	await Effect.runPromise(patchFx);
	const saved = await Effect.runPromise(repository.readProjectFx(initial.projectId));
	if (saved === null) throw new Error("Expected edited project.");
	const { interval: _interval, ...expected } = project.config.itemById.get(U.water)!;
	expect(saved.config.itemById.get(U.water)).toEqual({
		...expected,
		title: "Renamed",
	});
	expect(Object.hasOwn(saved.config.itemById.get(U.water)!, "interval")).toBe(false);
	await expect(Effect.runPromise(patchFx)).rejects.toThrow("changed from revision");

	expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision).toBe(
		saved.revision,
	);
});
