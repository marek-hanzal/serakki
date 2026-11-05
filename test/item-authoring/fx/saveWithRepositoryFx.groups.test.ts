import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { saveWithRepositoryFx } from "~/item-authoring/fx/saveWithRepositoryFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

it("commits an Item draft and sibling memberships in one revision, rejecting orphaned selectors atomically", async () => {
	const water = ItemSchema.parse({
		...studioTestPayload.config.items.water,
		groups: [
			"Resources",
		],
		conditions: [
			{
				uid: "condition:" + "resource-presence",
				title: "Resource presence",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: "resource-presence",
					title: "Resource presence",
					children: [
						{
							type: "range",
							min: 1,
							query: {
								distance: "any",
								selector: {
									type: "group",
									group: "Resources",
								},
							},
						},
					],
					not: false,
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
			},
		}),
	);
	const candidate = {
		...water,
		title: "Edited water",
		groups: [],
	};
	const replaceFn = vi.spyOn(repository, "replaceConfigFx");
	const result = await Effect.runPromise(
		saveWithRepositoryFx({
			config: project.config,
			expectedRevision: project.revision,
			projectId: project.projectId,
			item: candidate,
			groupMembershipChanges: {
				sibling: [
					"Resources",
				],
			},
		}).pipe(Effect.provideService(ProjectRepository, repository)),
	);
	expect(replaceFn).toHaveBeenCalledOnce();
	expect(result.commit.previousRevision).toBe(project.revision);
	expect(result.commit.revision).toBeGreaterThan(project.revision);
	expect(result.commit.config.itemById.get("water")).toMatchObject({
		title: "Edited water",
		groups: [],
	});
	expect(result.commit.config.itemById.get("sibling")?.groups).toEqual([
		"Resources",
	]);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(saved?.revision).toBe(result.commit.revision);

	await expect(
		Effect.runPromise(
			saveWithRepositoryFx({
				config: result.commit.config,
				expectedRevision: result.commit.revision,
				projectId: project.projectId,
				item: {
					...candidate,
					title: "Must not publish",
				},
				groupMembershipChanges: {
					sibling: [],
				},
			}).pipe(Effect.provideService(ProjectRepository, repository)),
		),
	).rejects.toThrow("references missing");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(saved);
});
