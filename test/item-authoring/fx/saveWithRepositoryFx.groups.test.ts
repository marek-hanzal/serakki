import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { saveWithRepositoryFx } from "~/item-authoring/fx/saveWithRepositoryFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

it("persists only current Item memberships and retains a referenced empty Group", async () => {
	const water = ItemSchema.parse({
		...studioTestPayload.config.items.water,
		groups: [
			"Resources",
		],
		conditions: [
			{
				uid: "resource-presence",
				title: "Resource presence",
				root: {
					type: "range",
					min: 1,
					query: {
						distance: "any",
						selector: {
							type: "group",
							groupUid: "Resources",
						},
					},
				},
			},
		],
	});
	const sibling = ItemSchema.parse({
		...studioTestPayload.config.items.water,
		uid: "sibling",
		title: "Sibling",
	});
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			...studioTestPayload,
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...studioTestPayload.config,
				items: {
					water,
					sibling,
				},
				groups: [
					{
						uid: "Resources",
						title: "Resources",
					},
				],
			},
		}),
	);
	const candidate = {
		...water,
		title: "Edited water",
		groups: [],
	};
	const replaceFn = vi.spyOn(repository, "replaceConfigFx");
	const upsertFn = vi.spyOn(repository, "upsertItemFx");
	const result = await Effect.runPromise(
		saveWithRepositoryFx({
			config: project.config,
			expectedRevision: project.revision,
			projectId: project.projectId,
			item: candidate,
		}).pipe(Effect.provideService(ProjectRepository, repository)),
	);
	expect(upsertFn).toHaveBeenCalledOnce();
	expect(replaceFn).not.toHaveBeenCalled();
	expect(result.commit.previousRevision).toBe(project.revision);
	expect(result.commit.revision).toBeGreaterThan(project.revision);
	expect(result.commit.config.itemById.get("water")).toMatchObject({
		title: "Edited water",
		groups: [],
	});
	expect(result.commit.config.itemById.get("sibling")).toEqual(sibling);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(saved?.revision).toBe(result.commit.revision);
	expect(saved?.config.groups).toEqual(project.config.groups);
	expect(saved?.config.itemById.get("water")?.groups).toEqual([]);
});
