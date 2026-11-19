import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { timeConditions } from "~test/condition/support/timeConditions";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { readItemDeleteImpactFx } from "~studio/authoring-mcp/fx/readItemDeleteImpactFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import {
	studioTestPayload,
	StudioTestUids as U,
} from "~test/project-authoring/support/studioTestPayload";

it("preserves Item-local catalogs and rejects dangling writes and Item deletion without publishing a revision", async () => {
	const config = GameConfigSchema.parse({
		...studioTestPayload.config,
		spaces: (studioTestPayload.config.spaces ?? []).map((space) => ({
			...space,
			board: [],
		})),

		items: {
			...studioTestPayload.config.items,
			[U.water]: {
				...studioTestPayload.config.items[U.water],
				artwork: {
					...studioTestPayload.config.items[U.water].artwork,
					alternatives: [
						{
							conditionUid: 2008,
							materialUid:
								studioTestPayload.config.items[U.water].artwork.materialUid,
						},
					],
				},
				groups: [
					2001,
				],
				production: {
					lines: [
						{
							...createLine({
								uid: 2011,
							}),
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "remove",
										available: 2002,
									},
								],
							},
							uid: 2010,
							runtimeMs: 0,
							ui: "default",
							visible: 2002,
							runWhile: 2002,
						},
					],
				},
				interval: [
					{
						uid: 2012,
						intervalMs: 100,
						type: "roll-set",
						sets: [
							{
								type: "roll",
								available: 2004,
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
												available: 2002,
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
						uid: 2013,
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: U.water,
						},
						dragged: {
							...OutcomePlanSchema.parse({
								type: "roll-set",
								sets: {
									type: "roll-set",
									sets: [
										{
											type: "roll",
											available: 2006,
											weight: 1,
											roll: [
												{
													chance: 1,
													outcome: [
														{
															type: "remove",
															available: 2002,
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
													available: 2002,
												},
											],
										},
									],
								})),
							}),
							available: 2002,
						},
					},
				],
				conditions: [
					{
						uid: 2002,
						title: "Has water",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: 2003,
							title: "Water present",
							children: [
								{
									type: "range",
									min: 1,
									query: {
										selector: {
											type: "item",
											itemUid: U.water,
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
						{
							uid: 2004,
							title: "outcome-only",
							rootUid: 2005,
						},
						{
							uid: 2006,
							title: "interaction-only",
							rootUid: 2007,
						},
						{
							uid: 2008,
							title: "appearance-only",
							rootUid: 2009,
						},
					].map(({ uid, title, rootUid }) => ({
						uid,
						title,
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: rootUid,
							title: "Water present",
							children: [
								{
									type: "range",
									min: 1,
									query: {
										selector: {
											type: "item",
											itemUid: U.water,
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
				uid: 2001,
				title: "Water",
			},
		],
	});
	config.items[2014] = {
		...structuredClone(config.items[U.water]),
		uid: 2014,
		title: "Observer",
		interval: undefined,
		artwork: {
			...config.items[U.water].artwork,
			alternatives: config.items[U.water].artwork.alternatives?.map((alternative) => ({
				...alternative,
				conditionUid: 2019,
			})),
		},
		conditions: [
			...timeConditions({
				daytime: 2015,
				daytimeRuleSet: 2016,
				nighttime: 2017,
				nighttimeRuleSet: 2018,
			}).conditions,
			{
				uid: 2019,
				title: "Water arrangement",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: 2020,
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
										itemUid: U.water,
									},
								},
								{
									dx: 1,
									dy: 0,
									expect: {
										type: "item",
										itemUid: U.water,
									},
								},
								{
									dx: 0,
									dy: -1,
									expect: {
										type: "group",
										groupUid: 2001,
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
						[2014]: config.items[2014],
					},
					groups: [
						{
							uid: 2001,
							title: "Water",
						},
					],
				},
			}),
		),
	).rejects.toThrow(
		JSON.stringify([
			"items",
			"2014",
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
	expect(saved.items[U.water].conditions).toEqual(config.items[U.water].conditions);
	expect(saved.items[U.water].production?.lines[0].runtimeMs).toEqual(
		config.items[U.water].production?.lines[0].runtimeMs,
	);

	for (const patch of [
		{
			conditions: [],
		},
		...[
			2004,
			2006,
			2008,
		].map((conditionUid) => ({
			conditions: config.items[U.water].conditions.filter(({ uid }) => uid !== conditionUid),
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
							[U.water]: {
								...saved.items[U.water],
								...patch,
							},
						},
						groups: [
							{
								uid: 2001,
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
						[2014]: saved.items[2014],
					},
					groups: [
						{
							uid: 2001,
							title: "Water",
						},
					],
				},
			}),
		),
	).rejects.toThrow("references missing");
	expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toEqual(created);
	const interval = config.items[U.water].interval?.[0];
	if (interval === undefined) throw new Error("Missing timer pool");
	const line = interval;
	for (const { linePatch, path } of [
		{
			linePatch: OutcomePlanSchema.parse({
				type: "roll-set",
				sets: readOutcomeSetsFn(line).map((set) => ({
					...set,
					available: 999991,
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
							available: 999991,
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
						...config.items[U.water],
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
				String(U.water),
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
				available: 999991,
			},
			path: [
				"available",
			],
		},
		{
			productionPatch: {
				visible: 999991,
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
						...config.items[U.water],
						production: {
							...config.items[U.water].production!,
							lines: [
								{
									...config.items[U.water].production!.lines[0],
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
				String(U.water),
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

	const preview = await Effect.runPromise(readItemDeleteImpactFx(created, U.water));
	expect(preview.impact).toBeNull();
	expect(
		preview.blockers
			.filter(({ path }) => path[1] === String(2014))
			.map(({ path, forceDeletable }) => ({
				path: path.join("."),
				forceDeletable,
			})),
	).toEqual([
		{
			path: "items.2014.conditions.2.root.children.0.cells.0.expect.itemUid",
			forceDeletable: false,
		},
		{
			path: "items.2014.conditions.2.root.children.0.cells.1.expect.itemUid",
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
					itemUid: U.water,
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
			itemUid: 2014,
			force: false,
		}),
	);
	const workspace = await Effect.runPromise(repository.readProjectFx(created.projectId));
	if (workspace === null) throw new Error("Project disappeared after Item deletion.");
	const ownPreview = await Effect.runPromise(readItemDeleteImpactFx(workspace, U.water));
	expect(ownPreview.blockers).toEqual([]);
	const removed = await Effect.runPromise(
		repository.deleteItemFx({
			projectId: created.projectId,
			expectedRevision: observerRemoved.revision,
			itemUid: U.water,
			force: false,
		}),
	);
	expect(removed.config.itemById.size).toBe(0);
});
