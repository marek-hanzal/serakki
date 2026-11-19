import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createItemAuthoringValidatorFn } from "~studio/item-authoring/fn/createItemAuthoringValidatorFn";
import { readDeleteBlockersFn } from "~studio/item-authoring/fn/readDeleteBlockersFn";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import {
	studioTestPayload,
	StudioTestUids as U,
} from "~test/project-authoring/support/studioTestPayload";

it("guards exact Order Production ownership across Item and Receive Self writes without publishing failed edits", async () => {
	const source = structuredClone(studioTestPayload.config);
	const target = {
		type: "query",
		itemUid: 2001,
		distance: "near-close",
	} as const;
	const orderLine = ProductionLineSchema.parse({
		runtimeMs: 0,
		uid: 2004,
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
									productionUid: 2002,
								},
							],
						},
					],
				},
			],
		},
	});
	const interactionLine = structuredClone(orderLine);
	interactionLine.uid = 2005;
	const interactionSet =
		interactionLine.outcome?.type === "roll-set" ? interactionLine.outcome.sets[0] : undefined;
	if (interactionSet?.type !== "roll") throw new Error("Missing interaction roll");
	interactionSet.roll[0]!.outcome[0] = {
		type: "order",
		target: {
			type: "self",
		},
		productionUid: 2002,
	};
	const recipe = ProductionLineSchema.parse({
		outcome: {
			type: "sequence",
			outcome: [],
		},
		runtimeMs: 0,
		uid: 2006,
		title: "Bake",
		input: [],
	});
	const config = GameConfigSchema.parse({
		...source,
		items: {
			[U.water]: {
				...source.items[U.water],

				production: {
					lines: [
						{
							...orderLine,
							uid: 2004,
							runtimeMs: 0,
						},
					],
				},
				interactions: [
					{
						uid: 2007,
						on: "receive",
						selector: {
							type: "item",
							itemUid: 2001,
						},
						dragged: InteractionBranchSchema.parse(interactionLine.outcome),
					},
				],
			},
			[2001]: {
				...source.items[U.water],
				uid: 2001,
				...timeConditions({
					daytime: 2010,
					daytimeRuleSet: 2011,
					nighttime: 2012,
					nighttimeRuleSet: 2013,
				}),
				title: "Bakery",

				production: {
					lines: [
						100,
						500,
					].map((runtimeMs) => ({
						...recipe,
						uid: runtimeMs === 100 ? 2003 : 2002,
						runtimeMs,
					})),
				},
			},
		},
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
	polymorphic.items[U.water]!.interactions![0]!.selector = {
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
	const bakery = saved.config.itemById.get(2001)!;
	const removedUse = {
		...bakery,
		production: {
			...bakery.production!,
			lines: bakery.production!.lines.filter(({ uid }) => uid !== 2002),
		},
	};
	const issue = createItemAuthoringValidatorFn(saved.config)(removedUse);
	expect(issue).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				path: [
					"production",
				],
				message: expect.stringContaining('["items","101","production","lines",0,'),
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
			itemUid: 2001,
		}),
	).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				forceDeletable: false,
				path: [
					"items",
					String(U.water),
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
				itemUid: 2001,
				force: true,
			}),
		),
	).rejects.toThrow();
	const invalid = serializeGameConfigFn(saved.config);
	const invalidBranch = invalid.items[U.water].interactions![0].dragged;
	const invalidSet = invalidBranch?.type === "roll-set" ? invalidBranch.sets[0] : undefined;
	if (invalidSet?.type !== "roll") throw new Error("Missing invalid interaction roll");
	invalidSet.roll[0]!.outcome[0] = {
		type: "order",
		target: {
			type: "self",
		},
		productionUid: 2004,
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
					lines: bakery.production!.lines.filter(({ uid }) => uid === 2002),
				},
			},
		}),
	);
	expect(retained.config.itemById.get(2001)?.production?.lines.map(({ uid }) => uid)).toEqual([
		2002,
	]);
});
