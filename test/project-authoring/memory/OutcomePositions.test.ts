import { Effect } from "effect";
import { expect, it } from "vitest";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";

it("guards both memory write paths and dimension edits without blocking unrelated pre-existing invalid origins", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const positioned = ItemSchema.parse({
		...editorTestPayload.config.items.water,
		lines: [
			createLine({
				outcome: OutcomeTableSchema.parse([
					{
						rules: [],
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "item",
										itemUid: "water",
										quantity: {
											min: 1,
											max: 1,
										},
										space: 0,
										position: {
											x: 1,
											y: 1,
										},
										rules: [],
									},
								],
							},
						],
					},
				]),
			}),
		],
	});
	const unfinished = ItemSchema.parse({
		...positioned,
		uid: "unfinished",
		lines: positioned.lines.map((line) => ({
			...line,
			uid: "unfinished:line",
		})),
	});
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			resources: editorTestPayload.resources,
			config: {
				...editorTestPayload.config,
				items: {
					water: {
						...positioned,
						lines: [],
					},
					unfinished,
				},
				templates: [
					{
						...editorTestPayload.config.templates![0]!,
						width: 1,
						height: 1,
					},
				],
			},
		}),
	);
	const writes = [
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: positioned,
		}),
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			config: {
				...serializeGameConfigFn(project.config),
				items: {
					water: positioned,
					unfinished,
				},
			},
		}),
	];
	for (const write of writes)
		await expect(Effect.runPromise(write)).rejects.toThrow("Target X must be below 1");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	const unrelated = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			item: {
				...editorTestPayload.config.items.water!,
				title: "Edited water",
			},
		}),
	);
	expect(unrelated.config.itemById.get("unfinished")).toEqual(unfinished);
	const admitted = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: unrelated.revision,
			config: {
				...serializeGameConfigFn(unrelated.config),
				templates: editorTestPayload.config.templates,
				items: {
					water: positioned,
					unfinished,
				},
			},
		}),
	);
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: admitted.revision,
				config: {
					...serializeGameConfigFn(admitted.config),
					templates: project.config.templates,
				},
			}),
		),
	).rejects.toThrow("Target X must be below 1");
	expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision).toBe(
		admitted.revision,
	);
});
