import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, it } from "vitest";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import {
	createExpiryLine,
	createLine,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-template-refs-");
});
afterEach(async () => harness.close());

const outcomeFn = (templateUid: string, inventory = false) =>
	OutcomeTableSchema.parse([
		{
			rules: [],
			roll: [
				{
					type: "guaranteed",
					outcome: [
						inventory
							? {
									type: "space",
									space: {
										type: "inventory",
										templateUid,
									},
									rules: [],
								}
							: {
									type: "template",
									templateUid,
									rules: [],
								},
					],
				},
			],
		},
	]);

it.each([
	false,
	true,
])(
	"rejects missing Template references from every item outcome owner before either write path publishes (inventory=%s)",
	async (inventory) => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const outcome = outcomeFn("missing-template", inventory);
		const patches = [
			{
				merge: [
					{
						action: "space",
						effect: "keep",
						space: {
							type: "inventory",
							templateUid: "missing-template",
						},
					},
				],
			},
			{
				lines: [
					createLine({
						outcome,
					}),
				],
			},
			{
				units: {
					amount: 1,
				},
				lines: [
					createExpiryLine(outcome, "line:template-units"),
				],
			},
			{
				lines: [
					createExpiryLine(outcome, "line:template-expiry"),
				],
				lifetime: {
					enable: true,
					rules: [],
					durationMs: 1000,
				},
			},
			{
				merge: [
					{
						action: "use",
						target: {
							type: "item",
							itemUid: "water",
						},
						effect: "keep",
						outcome,
					},
				],
			},
		];
		for (const patch of patches) {
			const item = ItemSchema.parse({
				...requireConfigItem(project.config, "water"),
				...patch,
			});
			await expect(
				Effect.runPromise(
					repository.upsertItemFx({
						projectId: project.projectId,
						expectedRevision: project.revision,
						item,
					}),
				),
			).rejects.toThrow("template missing-template does not exist");
			await expect(
				Effect.runPromise(
					repository.replaceConfigFx({
						projectId: project.projectId,
						expectedRevision: project.revision,
						config: {
							...serializeGameConfigFn(project.config),
							items: {
								...Object.fromEntries(project.config.itemById),
								water: item,
							},
						},
					}),
				),
			).rejects.toThrow("template missing-template does not exist");
		}
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.readProjectFx(project.projectId))).toEqual(project);
	},
);

it.each([
	false,
	true,
])(
	"allows unrelated unfinished items, but blocks removing a referenced Template until its outcome is repaired (inventory=%s)",
	async (inventory) => {
		const repository = await harness.openRepository();
		const broken = ItemSchema.parse({
			...editorTestPayload.config.items.water,
			uid: "unfinished",
			units: {
				amount: 1,
			},
			lines: [
				createExpiryLine(outcomeFn("not-authored-yet"), "line:unfinished-termination"),
			],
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
						...editorTestPayload.config.items,
						unfinished: broken,
					},
				},
			}),
		);
		const saved = await Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				item: {
					...project.config.itemById.get("water")!,
					units: {
						amount: 1,
					},
					lines: [
						{
							uid: "water:termination",
							title: "Termination",
							trigger: "item-termination",
							terminationCause: "depleted" as const,
							weight: 1,
							default: false,
							show: false,
							enable: true,
							runtimeMs: 0,
							input: [],
							outcome: outcomeFn("initial", inventory),
							rules: [],
						},
					],
				},
			}),
		);
		await expect(
			Effect.runPromise(
				repository.replaceConfigFx({
					projectId: project.projectId,
					expectedRevision: saved.revision,
					config: serializeGameConfigFn({
						...saved.config,
						templates: [],
						start: {
							currentSpace: 0,
							spaces: [],
						},
					}),
				}),
			),
		).rejects.toThrow("template initial does not exist");
		expect(
			(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision,
		).toBe(saved.revision);
		const repaired = await Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: saved.revision,
				config: {
					...serializeGameConfigFn(saved.config),
					templates: [],
					start: {
						currentSpace: 0,
						spaces: [],
					},
					items: {
						...Object.fromEntries(saved.config.itemById),
						water: project.config.itemById.get("water")!,
					},
				},
			}),
		);
		expect(repaired.config.templates).toEqual([]);
		expect(repaired.config.itemById.get("unfinished")).toEqual(broken);
	},
);
