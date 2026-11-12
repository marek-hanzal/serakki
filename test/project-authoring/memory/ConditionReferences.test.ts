import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { readItemDeleteImpactFx } from "~/authoring-mcp/fx/readItemDeleteImpactFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

it("preserves Item-local catalogs and rejects dangling writes and Item deletion without publishing a revision", async () => {
	const config = GameConfigSchema.parse({
		...studioTestPayload.config,
		spaces: (studioTestPayload.config.spaces ?? []).map((space) => ({
			...space,
			board: [],
		})),

		items: {
			...studioTestPayload.config.items,
			water: {
				...studioTestPayload.config.items.water,
				artwork: {
					...studioTestPayload.config.items.water.artwork,
					alternatives: [
						{
							conditionUid: "appearance-only",
							materialUid: studioTestPayload.config.items.water.artwork.materialUid,
						},
					],
				},
				groups: [
					"Water",
				],
				production: {
					lines: [
						{
							...createLine({
								uid: "line:water-production",
							}),
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "remove",
										available: "has-water",
									},
								],
							},
							uid: "production:water",
							runtimeMs: 0,
							ui: "default",
							visible: "has-water",
							runWhile: "has-water",
						},
					],
				},
				interval: [
					{
						uid: "interval",
						intervalMs: 100,
						type: "roll-set",
						sets: [
							{
								type: "roll",
								available: "outcome-only",
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
												available: "has-water",
											},
										],
									},
								],
							},
						],
					},
				],
				interactions: [
					{
						uid: "interaction:4551bc04345cdc344e262198",
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: "water",
						},
						dragged: {
							...OutcomePlanSchema.parse({
								type: "roll-set",
								sets: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											available: "interaction-only",
											weight: 1,
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "remove",
															available: "has-water",
														},
													],
												},
											],
										},
									],
								}.sets.map((set) => ({
									...set,
									roll: [
										...set.roll,
										{
											chance: 1,
											outcome: [
												{
													type: "item",
													subject: "self",
													placement: "drop",
													available: "has-water",
												},
											],
										},
									],
								})),
							}),
							available: "has-water",
						},
					},
				],
				conditions: [
					{
						uid: "has-water",
						title: "Has water",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: "water-present",
							title: "Water present",
							children: [
								{
									type: "range",
									min: 1,
									query: {
										selector: {
											type: "item",
											itemUid: "water",
										},
										distance: "any",
									},
								},
								{
									type: "time",
									min: 480,
									max: 1020,
								},
							],
							not: false,
						},
					},
					...[
						"outcome-only",
						"interaction-only",
						"appearance-only",
					].map((uid) => ({
						uid,
						title: uid,
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: `water-present:${uid}`,
							title: "Water present",
							children: [
								{
									type: "range",
									min: 1,
									query: {
										selector: {
											type: "item",
											itemUid: "water",
										},
										distance: "any",
									},
								},
								{
									type: "time",
									min: 480,
									max: 1020,
								},
							],
							not: false,
						},
					})),
				],
			},
		},
		groups: [
			{
				uid: "Water",
				title: "Water",
			},
		],
	});
	config.items.observer = {
		...structuredClone(config.items.water),
		uid: "observer",
		title: "Observer",
		interval: undefined,
		artwork: {
			...config.items.water.artwork,
			alternatives: config.items.water.artwork.alternatives?.map((alternative) => ({
				...alternative,
				conditionUid: "condition:water-present",
			})),
		},
		conditions: [
			...timeConditions.conditions,
			{
				uid: "condition:" + "water-present",
				title: "Water arrangement",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: "water-present",
					title: "Water arrangement",
					children: [
						{
							type: "pattern",
							not: false,
							cells: [
								{
									dx: -1,
									dy: 0,
									expect: {
										type: "item",
										itemUid: "water",
									},
								},
								{
									dx: 1,
									dy: 0,
									expect: {
										type: "item",
										itemUid: "water",
									},
								},
								{
									dx: 0,
									dy: -1,
									expect: {
										type: "group",
										groupUid: "Water",
									},
								},
								{
									dx: -1,
									dy: -1,
									expect: "empty",
								},
								{
									dx: 1,
									dy: -1,
									expect: {
										type: "any",
									},
								},
							],
						},
					],
					not: false,
				},
			},
		],
		groups: undefined,

		production: undefined,
		interactions: undefined,
	};
	const creation = {
		...studioTestPayload,
		version: {
			major: 1,
			minor: 0,
		},
		config,
	};
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	await expect(
		Effect.runPromise(
			repository.createProjectFx({
				...creation,
				config: {
					...config,
					items: {
						observer: config.items.observer,
					},
					groups: [
						{
							uid: "Water",
							title: "Water",
						},
					],
				},
			}),
		),
	).rejects.toThrow(
		JSON.stringify([
			"items",
			"observer",
			"conditions",
			2,
			"root",
			"children",
			0,
			"cells",
			0,
			"expect",
			"itemUid",
		]),
	);
	expect(await Effect.runPromise(repository.listProjectsFx)).toEqual([]);
	const created = await Effect.runPromise(repository.createProjectFx(creation));
	const saved = serializeGameConfigFn(created.config);
	expect(saved.items.water.conditions).toEqual(config.items.water.conditions);
	expect(saved.items.water.production?.lines[0].runtimeMs).toEqual(
		config.items.water.production?.lines[0].runtimeMs,
	);

	for (const patch of [
		{
			conditions: [],
		},
		...[
			"outcome-only",
			"interaction-only",
			"appearance-only",
		].map((conditionUid) => ({
			conditions: config.items.water.conditions.filter(({ uid }) => uid !== conditionUid),
		})),
	]) {
		await expect(
			Effect.runPromise(
				repository.replaceConfigFx({
					projectId: created.projectId,
					expectedRevision: created.revision,
					config: {
						...saved,
						items: {
							...saved.items,
							water: {
								...saved.items.water,
								...patch,
							},
						},
						groups: [
							{
								uid: "Water",
								title: "Water",
							},
						],
					},
				}),
			),
		).rejects.toThrow("references missing");
		expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toEqual(
			created,
		);
	}
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: created.projectId,
				expectedRevision: created.revision,
				config: {
					...saved,
					items: {
						observer: saved.items.observer,
					},
					groups: [
						{
							uid: "Water",
							title: "Water",
						},
					],
				},
			}),
		),
	).rejects.toThrow("references missing");
	expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toEqual(created);
	const interval = config.items.water.interval?.[0];
	if (interval === undefined) throw new Error("Missing timer pool");
	const line = interval;
	for (const { linePatch, path } of [
		{
			linePatch: OutcomePlanSchema.parse({
				type: "roll-set",
				sets: readOutcomeSetsFn(line).map((set) => ({
					...set,
					available: "missing-condition",
				})),
			}),
			path: [
				"sets",
				0,
				"available",
			],
		},
		{
			linePatch: OutcomePlanSchema.parse({
				type: "roll-set",
				sets: readOutcomeSetsFn(line).map((set) => ({
					...set,
					roll: readOutcomeRollsFn(set).map((roll) => ({
						...roll,
						outcome: roll.outcome.map((outcome) => ({
							...outcome,
							available: "missing-condition",
						})),
					})),
				})),
			}),
			path: [
				"sets",
				0,
				"roll",
				0,
				"outcome",
				0,
				"available",
			],
		},
	]) {
		await expect(
			Effect.runPromise(
				repository.upsertItemFx({
					projectId: created.projectId,
					expectedRevision: created.revision,
					item: {
						...config.items.water,
						interval: [
							{
								...interval,
								...linePatch,
							},
						],
					},
				}),
			),
		).rejects.toThrow(
			JSON.stringify([
				"items",
				"water",
				"interval",
				0,
				...path,
			]),
		);
		expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toEqual(
			created,
		);
	}
	for (const { productionPatch, path } of [
		{
			productionPatch: {
				available: "missing-condition",
			},
			path: [
				"available",
			],
		},
		{
			productionPatch: {
				visible: "missing-condition",
			},
			path: [
				"visible",
			],
		},
	]) {
		await expect(
			Effect.runPromise(
				repository.upsertItemFx({
					projectId: created.projectId,
					expectedRevision: created.revision,
					item: {
						...config.items.water,
						production: {
							...config.items.water.production!,
							lines: [
								{
									...config.items.water.production!.lines[0],
									...productionPatch,
								},
							],
						},
					},
				}),
			),
		).rejects.toThrow(
			JSON.stringify([
				"items",
				"water",
				"production",
				"lines",
				0,
				...path,
			]),
		);
		expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toEqual(
			created,
		);
	}

	const preview = await Effect.runPromise(readItemDeleteImpactFx(created, "water"));
	expect(preview.impact).toBeNull();
	expect(
		preview.blockers
			.filter(({ path }) => path[1] === "observer")
			.map(({ path, forceDeletable }) => ({
				path: path.join("."),
				forceDeletable,
			})),
	).toEqual([
		{
			path: "items.observer.conditions.2.root.children.0.cells.0.expect.itemUid",
			forceDeletable: false,
		},
		{
			path: "items.observer.conditions.2.root.children.0.cells.1.expect.itemUid",
			forceDeletable: false,
		},
	]);
	for (const force of [
		false,
		true,
	])
		await expect(
			Effect.runPromise(
				repository.deleteItemFx({
					projectId: created.projectId,
					expectedRevision: created.revision,
					itemUid: "water",
					force,
				}),
			),
		).rejects.toThrow(
			force ? "force delete does not remove Condition Rules" : "still referenced",
		);
	expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toEqual(created);
	const observerRemoved = await Effect.runPromise(
		repository.deleteItemFx({
			projectId: created.projectId,
			expectedRevision: created.revision,
			itemUid: "observer",
			force: false,
		}),
	);
	const workspace = await Effect.runPromise(repository.readProjectFx(created.projectId));
	if (workspace === null) throw new Error("Project disappeared after Item deletion.");
	const ownPreview = await Effect.runPromise(readItemDeleteImpactFx(workspace, "water"));
	expect(ownPreview.blockers).toEqual([]);
	const removed = await Effect.runPromise(
		repository.deleteItemFx({
			projectId: created.projectId,
			expectedRevision: observerRemoved.revision,
			itemUid: "water",
			force: false,
		}),
	);
	expect(removed.config.itemById.size).toBe(0);
});
