import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { createItemFx } from "~studio/authoring-mcp/fx/createItemFx";
import { CreateItemInputSchema } from "~studio/authoring-mcp/schema/CreateItemInputSchema";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

const allocation = vi.hoisted((): { uid: number | undefined } => ({
	uid: undefined,
}));

// Allocation never returns an occupied UID, so only a forced UID reaches the create-only guard.
vi.mock("~studio/project-authoring/fx/allocateProjectUidFx", async (importOriginal) => {
	const original =
		await importOriginal<typeof import("~studio/project-authoring/fx/allocateProjectUidFx")>();
	return {
		allocateProjectUidFx: (occupied: ReadonlySet<number>) =>
			allocation.uid === undefined
				? original.allocateProjectUidFx(occupied)
				: Effect.succeed(allocation.uid),
	};
});

afterEach(() => {
	allocation.uid = undefined;
	vi.restoreAllMocks();
});

const createFixtureFn = async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestPayload.config,
			resources: studioTestPayload.resources,
		}),
	);
	const replaceFn = vi.spyOn(repository, "replaceConfigFx");
	const createFx = createItemFx({
		input: CreateItemInputSchema.parse({
			token: "token",
			title: "Created",
			description: "Created through the guarded config replacement.",
		}),
		notifyProjectChangedFn: () => undefined,
		project,
	}).pipe(Effect.provideService(ProjectRepository, repository));
	return {
		createFx,
		project,
		replaceFn,
		repository,
	};
};

it("commits the new Item through one guarded config replacement at the read revision", async () => {
	const { createFx, project, replaceFn, repository } = await createFixtureFn();
	const receipt = await Effect.runPromise(createFx);
	expect(replaceFn).toHaveBeenCalledOnce();
	expect(replaceFn.mock.calls[0]?.[0]).toMatchObject({
		projectId: project.projectId,
		expectedRevision: project.revision,
	});
	const [itemUid] = receipt.itemUids;
	if (itemUid === undefined) throw new Error("Expected a created Item UID.");
	expect(project.config.itemById.has(itemUid)).toBe(false);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(saved?.revision).toBeGreaterThan(project.revision);
	expect(saved?.config.itemById.get(itemUid)?.title).toBe("Created");
	expect(saved?.config.itemById.get(U.water)).toEqual(project.config.itemById.get(U.water));
});

it("refuses a live UID collision instead of reinterpreting create intent as an edit", async () => {
	allocation.uid = U.water;
	const { createFx, project, replaceFn, repository } = await createFixtureFn();
	await expect(Effect.runPromise(createFx)).rejects.toThrow(`Item ${U.water} already exists.`);
	expect(replaceFn).not.toHaveBeenCalled();
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});
