import { DirectOutcomePlanSchema } from "~/outcome/schema/DirectOutcomePlanSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createItemAuthoringValidatorFn } from "~/item-authoring/fn/createItemAuthoringValidatorFn";
import { readDeleteBlockersFn } from "~/item-authoring/fn/readDeleteBlockersFn";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

it("guards exact Order Production ownership across Item, Receive Self and Space writes without publishing failed edits", async () => {
	const source = structuredClone(studioTestPayload.config);
	const target = {
		type: "query",
		itemUid: "bakery",
		distance: "near-close",
	} as const;
	const orderLine = ProductionLineSchema.parse({
		runtimeMs: 0,
		uid: "order",
		title: "Order",
		input: [],
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "order",
									target,
									productionUid: "slow",
								},
							],
						},
					],
				},
			],
		},
	});
	const interactionLine = structuredClone(orderLine);
	interactionLine.uid = "interaction-order";
	readOutcomeRollsFn(readOutcomeSetsFn(interactionLine.outcome!)[0]!)[0]!.outcome[0] = {
		type: "order",
		target: {
			type: "self",
		},
		productionUid: "slow",
	};
	const recipe = ProductionLineSchema.parse({
		runtimeMs: 0,
		uid: "recipe",
		title: "Bake",
		input: [],
	});
	const config = GameConfigSchema.parse({
		...source,
		items: {
			water: {
				...source.items.water,

				production: {
					maxQueueSize: 1,
					lines: [
						{
							...orderLine,
							uid: "order",
							runtimeMs: 0,
						},
					],
				},
				interactions: [
					{
						uid: "interaction",
						on: "receive",
						selector: {
							type: "item",
							itemUid: "bakery",
						},
						dragged: DirectOutcomePlanSchema.parse(interactionLine.outcome),
					},
				],
			},
			bakery: {
				...source.items.water,
				uid: "bakery",
				title: "Bakery",

				production: {
					maxQueueSize: 2,
					lines: [
						100,
						500,
					].map((runtimeMs) => ({
						...recipe,
						uid: runtimeMs === 100 ? "fast" : "slow",
						runtimeMs,
					})),
				},
			},
		},
		spaces: source.spaces.map((space, index) =>
			index === 0
				? {
						...space,
						conditions: source.items.water.conditions,
						interval: [
							{
								uid: "interval",
								intervalMs: 100,
								...{
									type: "roll-set",
									sets: [
										{
											type: "roll",
											weight: 1,
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "order",
															target,
															productionUid: "slow",
														},
													],
												},
											],
										},
									],
								},
							},
						],
					}
				: space,
		),
	});
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const saved = await Effect.runPromise(
		repository.createProjectFx({
			...studioTestPayload,
			config,
			version: {
				major: 1,
				minor: 0,
			},
		}),
	);
	const polymorphic = serializeGameConfigFn(saved.config);
	polymorphic.items.water!.interactions![0]!.selector = {
		type: "any",
	};
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: saved.projectId,
				expectedRevision: saved.revision,
				config: polymorphic,
			}),
		),
	).rejects.toThrow("productionUid");
	expect(await Effect.runPromise(repository.readProjectFx(saved.projectId))).toEqual(saved);
	const bakery = saved.config.itemById.get("bakery")!;
	const removedUse = {
		...bakery,
		production: {
			...bakery.production!,
			lines: bakery.production!.lines.filter(({ uid }) => uid !== "slow"),
		},
	};
	const issue = createItemAuthoringValidatorFn(saved.config)(removedUse);
	expect(issue).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				path: [
					"production",
				],
				message: expect.stringContaining('["spaces",0,"interval",0,'),
			}),
		]),
	);
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: saved.projectId,
				expectedRevision: saved.revision,
				item: removedUse,
			}),
		),
	).rejects.toThrow("productionUid");
	expect(
		readDeleteBlockersFn({
			config: saved.config,
			itemUid: "bakery",
		}),
	).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				forceDeletable: false,
				path: [
					"items",
					"water",
					"production",
					"lines",
					0,
					"outcome",
					"sets",
					0,
					"roll",
					0,
					"outcome",
					0,
					"target",
					"itemUid",
				],
			}),
		]),
	);
	await expect(
		Effect.runPromise(
			repository.deleteItemFx({
				projectId: saved.projectId,
				expectedRevision: saved.revision,
				itemUid: "bakery",
				force: true,
			}),
		),
	).rejects.toThrow();
	const invalid = serializeGameConfigFn(saved.config);
	readOutcomeRollsFn(
		readOutcomeSetsFn(invalid.items.water.interactions![0].dragged)[0]!,
	)[0]!.outcome[0] = {
		type: "order",
		target: {
			type: "self",
		},
		productionUid: "order",
	};
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: saved.projectId,
				expectedRevision: saved.revision,
				config: invalid,
			}),
		),
	).rejects.toThrow("does not exist on Item Bakery");
	expect(await Effect.runPromise(repository.readProjectFx(saved.projectId))).toEqual(saved);
	const retained = await Effect.runPromise(
		repository.upsertItemFx({
			projectId: saved.projectId,
			expectedRevision: saved.revision,
			item: {
				...bakery,
				production: {
					...bakery.production!,
					lines: bakery.production!.lines.filter(({ uid }) => uid === "slow"),
				},
			},
		}),
	);
	expect(retained.config.itemById.get("bakery")?.production?.lines.map(({ uid }) => uid)).toEqual(
		[
			"slow",
		],
	);
});
