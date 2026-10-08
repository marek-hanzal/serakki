import { Effect } from "effect";
import { expect, it } from "vitest";

import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";

it("rejects Item resource admission in both memory write paths without mutating the canonical project or resource bodies", async () => {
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
			config: editorTestPayload.config,
			resources: editorTestPayload.resources,
		}),
	);
	const resources = repository.readResourcesFn();
	const water = requireConfigItem(project.config, "water");
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				item: {
					...water,
					uid: "new-overlay",
					artwork: {
						...water.artwork,
						default: [
							"water",
						],
					},
				},
			}),
		),
	).rejects.toThrow("items.new-overlay.artwork.default.0");
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: {
					...serializeGameConfigFn(project.config),
					items: {
						water: {
							...water,
							music: "item-water",
						},
					},
				},
			}),
		),
	).rejects.toThrow("resource item-water must be music, but its type is artwork");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	expect(repository.readResourcesFn()).toEqual(resources);
	const repaired = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...water,
				uid: "new-overlay",
			},
		}),
	);
	expect(repaired.revision).toBeGreaterThan(project.revision);
});
