import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";

import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourceFx } from "~studio/game-config-compiler/fx/compileGameSourceFx";
import type { StartSchema } from "~/game-start/schema/StartSchema";
import {
	createLine,
	createOutput,
	createProducerItem,
	createRootSource,
	createSimpleItem,
	createItemBase,
	ValidationTestUids,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { timeConditions } from "~test/condition/support/timeConditions";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";

const Uids = {
	water: 101,
	producer: 102,
	portal: 103,
	recordKey: 104,
	embedded: 105,
	missingInput: 111,
	missingOutput: 112,
	missingReplacement: 113,
	missingInteractionItem: 114,
	missingMaterialItem: 115,
	declaredGroup: 701,
	missingMemberGroup: 702,
	missingSelectorGroup: 703,
	waterMaterial: 502,
	missingMaterial: 503,
	missingMaterialCondition: 1101,
	presence: 1102,
	missingLeaf: 1103,
	missingCondition: 1104,
	missingRun: 1105,
	missingIntervalCondition: 1106,
	missingCandidate: 1107,
	missingSet: 1108,
	missingInteractionSet: 1109,
	missingInteractionLeaf: 1110,
	daytime: 1111,
	firstLine: 602,
	secondLine: 604,
	embeddedLine: 605,
	line: 606,
	interaction: 801,
	conditionalInteraction: 802,
	validInterval: 901,
	missingInterval: 902,
	energy: 1201,
	remoteSpace: 202,
	missingSpace: 203,
	interval: 903,
	missingPlaylist: 1301,
	daytimeRuleSet: 1112,
	nighttime: 1113,
	nighttimeRuleSet: 1114,
} as const;

const compileItems = (
	items: Record<number, unknown>,
	start: StartSchema.Type = {
		time: 720,
		currentSpaceUid: ValidationTestUids.initialSpace,
		initialSpaceUids: [
			ValidationTestUids.initialSpace,
		],
	},
) =>
	Effect.runPromise(
		compileGameSourceFx(
			createRootSource({
				items,
				start,
			}),
		).pipe(Effect.provide(TestEngineImageLayer)),
	);

const materialInput = (itemUid: number) => ({
	type: "materials" as const,
	quantity: 1,
	query: {
		distance: "close" as const,
		selector: {
			type: "item" as const,
			itemUid,
		},
	},
});

describe("completed config reference validation", () => {
	it("rejects unknown Group memberships and selectors at their exact authored identities", async () => {
		const result = await Effect.runPromise(
			compileGameSourceFx(
				createRootSource({
					groups: [
						{
							uid: Uids.declaredGroup,
							title: "Declared empty Group",
						},
					],
					items: {
						[Uids.water]: {
							...createSimpleItem({
								uid: Uids.water,
							}),
							groups: [
								Uids.missingMemberGroup,
							],
							conditions: [
								{
									uid: Uids.presence,
									title: "Presence",
									root: {
										type: "range",
										min: 1,
										query: {
											distance: "any",
											selector: {
												type: "group",
												groupUid: Uids.missingSelectorGroup,
											},
										},
									},
								},
							],
						},
					},
				}),
			).pipe(Effect.provide(TestEngineImageLayer)),
		);
		expect(result.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					reference: DiagnosticRecordEntityEnumSchema.enum.Group,
					referenceId: Uids.missingMemberGroup,
					path: [
						"items",
						String(Uids.water),
						"groups",
						0,
					],
				}),
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					reference: DiagnosticRecordEntityEnumSchema.enum.Group,
					referenceId: Uids.missingSelectorGroup,
					path: [
						"items",
						String(Uids.water),
						"conditions",
						0,
						"root",
						"query",
						"selector",
						"groupUid",
					],
				}),
			]),
		);
	});

	it("reports an Item Material reference at its authored field without treating it as Artwork", async () => {
		const result = await Effect.runPromise(
			compileGameSourceFx(
				createRootSource({
					items: {
						[Uids.water]: {
							...createSimpleItem({
								uid: Uids.water,
							}),
							artwork: {
								materialUid: Uids.waterMaterial,
								scale: 1,
								alternatives: [
									{
										conditionUid: Uids.missingMaterialCondition,
										materialUid: Uids.missingMaterial,
									},
								],
							},
						},
					},
					materials: [],
				}),
			).pipe(Effect.provide(TestEngineImageLayer)),
		);
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				reference: DiagnosticRecordEntityEnumSchema.enum.Material,
				referenceId: Uids.waterMaterial,
				source: "/game/project.json",
				path: [
					"items",
					String(Uids.water),
					"artwork",
					"materialUid",
				],
			}),
		);
		expect(result.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Material,
					referenceId: Uids.missingMaterial,
					path: [
						"items",
						String(Uids.water),
						"artwork",
						"alternatives",
						0,
						"materialUid",
					],
				}),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
					referenceId: Uids.missingMaterialCondition,
					path: [
						"items",
						String(Uids.water),
						"artwork",
						"alternatives",
						0,
						"conditionUid",
					],
				}),
			]),
		);
	});

	it("reports canonical record key and embedded UID mismatches", async () => {
		const result = await compileItems({
			[Uids.recordKey]: createSimpleItem({
				uid: Uids.embedded,
			}),
		});

		expect(result.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.ConfigKeyUidMismatch,
					entity: DiagnosticRecordEntityEnumSchema.enum.Item,
					key: Uids.recordKey,
					uid: Uids.embedded,
				}),
			]),
		);
	});

	it("reports missing start, selector, and output item references together", async () => {
		const producer = {
			...createProducerItem({
				uid: Uids.producer,
				lines: [
					createLine({
						uid: Uids.line,
						input: [
							{
								type: "materials" as const,
								query: {
									distance: "far",
									selector: {
										type: "item" as const,
										itemUid: Uids.missingInput,
									},
								},
								quantity: 1,
							},
						],
						outcome: createOutput([
							{
								itemUid: Uids.missingOutput,
							},
						]),
					}),
				],
			}),
		};
		readOutcomeRollsFn(
			readOutcomeSetsFn(producer.production?.lines[0]?.outcome)?.[0],
		)[0]?.outcome.push(
			{
				type: "playlist",
				playlistUid: Uids.missingPlaylist,
			},
			{
				type: "time",
				time: 720,
			},
			{
				type: "replace",
				itemUid: Uids.missingReplacement,
			},
			{
				type: "remove",
			},
		);
		producer.interactions = [
			{
				uid: Uids.interaction,
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: producer.uid,
				},
				dragged: {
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
											type: "remove",
										},
									],
								},
							],
						},
					],
				},
				receiver: {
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
											type: "replace",
											itemUid: Uids.missingInteractionItem,
										},
									],
								},
							],
						},
					],
				},
			},
		];
		const result = await compileItems(
			{
				[producer.uid]: producer,
			},
			{
				time: 720,
				currentSpaceUid: ValidationTestUids.initialSpace,
				initialSpaceUids: [
					ValidationTestUids.initialSpace,
					Uids.missingSpace,
				],
			},
		);
		const missing = result.diagnostics.filter(
			({ code }) => code === DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
		);
		expect(missing).toHaveLength(6);

		expect(missing).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Playlist,
					referenceId: Uids.missingPlaylist,
					source: "/game/project.json",
					path: [
						"items",
						String(producer.uid),
						"production",
						"lines",
						0,
						"outcome",
						"sets",
						0,
						"roll",
						0,
						"outcome",
						1,
						"playlistUid",
					],
				}),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Space,
					referenceId: Uids.missingSpace,
				}),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					referenceId: Uids.missingReplacement,
					path: [
						"items",
						String(producer.uid),
						"production",
						"lines",
						0,
						"outcome",
						"sets",
						0,
						"roll",
						0,
						"outcome",
						3,
						"itemUid",
					],
				}),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					referenceId: Uids.missingInteractionItem,
					path: [
						"items",
						String(producer.uid),
						"interactions",
						0,
						"receiver",
						"sets",
						0,
						"roll",
						0,
						"outcome",
						0,
						"itemUid",
					],
				}),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					referenceId: Uids.missingInput,
				}),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					referenceId: Uids.missingOutput,
				}),
			]),
		);
	});

	it("reports material selectors and leaf Outcome Condition references at their authored paths", async () => {
		const portal = {
			...createItemBase({
				uid: Uids.portal,
			}),
			interval: [
				{
					uid: Uids.interval,
					intervalMs: 100,
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							roll: [
								{
									chance: 0,
									outcome: [
										{
											type: "space",
											space: {
												type: "space",
												spaceUid: Uids.remoteSpace,
											},
											available: Uids.missingLeaf,
										},
										{
											type: "item",
											subject: "item",
											itemUid: Uids.missingOutput,
											placement: "drop",
											quantity: {
												min: 1,
												max: 1,
											},
										},
									],
								},
							],
						},
					],
				},
			],
			production: {
				lines: [
					{
						...createLine({
							uid: Uids.embeddedLine,
							input: [
								materialInput(Uids.missingMaterialItem),
							],
						}),
						uid: Uids.line,
						runtimeMs: 0,
						ui: "default",
					},
				],
			},
		};
		const result = await compileItems({
			[portal.uid]: portal,
		});
		const missing = result.diagnostics.filter(
			({ code }) => code === DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
		);
		expect(
			missing.filter(
				(diagnostic) =>
					diagnostic.code === DiagnosticCodeEnumSchema.enum.ConfigMissingReference &&
					diagnostic.reference === DiagnosticRecordEntityEnumSchema.enum.Condition,
			),
		).toHaveLength(1);
		expect(missing).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					referenceId: Uids.missingMaterialItem,
				}),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					referenceId: Uids.missingOutput,
					path: [
						"items",
						String(portal.uid),
						"interval",
						0,
						"sets",
						0,
						"roll",
						0,
						"outcome",
						1,
						"itemUid",
					],
				}),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
					referenceId: Uids.missingLeaf,
					path: [
						"items",
						String(portal.uid),
						"interval",
						0,
						"sets",
						0,
						"roll",
						0,
						"outcome",
						0,
						"available",
					],
				}),
			]),
		);
	});

	it("preserves authored Line and binding indices while validating Condition references", async () => {
		const producer = createProducerItem({
			uid: Uids.producer,
			...timeConditions(Uids),
			lines: [
				createLine({
					uid: Uids.firstLine,
				}),
				{
					...createLine({
						uid: Uids.secondLine,
					}),
					visible: Uids.missingCondition,
					runWhile: Uids.missingRun,
				},
				createLine({
					uid: Uids.secondLine,
				}),
			],
		});
		const result = await compileItems({
			[producer.uid]: {
				...producer,
				counters: [
					{
						uid: Uids.energy,
						initial: 1,
						max: 10,
					},
				],
				interval: [
					{
						uid: Uids.validInterval,
						intervalMs: 100,
						available: Uids.daytime,
						type: "roll",
						roll: [
							{
								chance: 0,
								outcome: [
									{
										type: "time",
										time: 0,
									},
								],
							},
						],
					},
					{
						uid: Uids.missingInterval,
						intervalMs: 100,
						available: Uids.missingIntervalCondition,
						type: "roll-set",
						sets: [
							{
								type: "roll",
								roll: [
									{
										chance: 0,
										outcome: [
											{
												type: "time",
												time: 0,
											},
										],
									},
								],
								weight: 2,
							},
							{
								type: "roll",
								roll: [
									{
										chance: 0,
										outcome: [
											{
												type: "time",
												time: 0,
											},
										],
									},
								],
								available: Uids.missingCandidate,
								weight: 3,
							},
						],
					},
				],
			},
		});
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				path: [
					"items",
					String(producer.uid),
					"production",
					"lines",
					1,
					"visible",
				],
				referenceId: Uids.missingCondition,
			}),
		);
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				path: [
					"items",
					String(producer.uid),
					"production",
					"lines",
					1,
					"runWhile",
				],
				referenceId: Uids.missingRun,
			}),
		);
		for (const [field, referenceId] of [
			[
				"header",
				Uids.missingIntervalCondition,
			],
			[
				"available",
				Uids.missingCandidate,
			],
		] as const)
			expect(result.diagnostics).toContainEqual(
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					source: "/game/project.json",
					path: [
						"items",
						String(producer.uid),
						"interval",
						1,
						...(field === "available"
							? [
									"sets",
									1,
									field,
								]
							: [
									"available",
								]),
					],
					referenceId,
				}),
			);
	});

	it("preserves set and leaf Condition reference paths across Production and Apply/Receive Lines", async () => {
		const producer = createProducerItem({
			uid: Uids.producer,
			lines: [
				{
					...createLine({
						uid: Uids.line,
					}),
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								available: Uids.missingSet,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												subject: "item" as const,
												type: "item",
												itemUid: Uids.producer,
												quantity: {
													min: 1,
													max: 1,
												},
												placement: "drop",
											},
										],
									},
								],
							},
						],
					},
				},
			],
		});
		producer.interactions = [
			{
				uid: Uids.conditionalInteraction,
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: producer.uid,
				},
				dragged: InteractionBranchSchema.parse({
					type: "roll-set",
					sets: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								available: Uids.missingInteractionSet,
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												type: "remove",
												available: Uids.missingInteractionLeaf,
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
								chance: 1 as const,
								outcome: [
									{
										type: "item",
										subject: "self",
										placement: "drop",
									},
								],
							},
						],
					})),
				}),
			},
		];
		const result = await compileItems({
			[producer.uid]: producer,
		});

		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				path: [
					"items",
					String(producer.uid),
					"production",
					"lines",
					0,
					"outcome",
					"sets",
					0,
					"available",
				],
				reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
				referenceId: Uids.missingSet,
			}),
		);
		for (const [referenceId, path] of [
			[
				Uids.missingInteractionSet,
				[
					"items",
					String(producer.uid),
					"interactions",
					0,
					"dragged",
					"sets",
					0,
					"available",
				],
			],
			[
				Uids.missingInteractionLeaf,
				[
					"items",
					String(producer.uid),
					"interactions",
					0,
					"dragged",
					"sets",
					0,
					"roll",
					0,
					"outcome",
					0,
					"available",
				],
			],
		])
			expect(result.diagnostics).toContainEqual(
				expect.objectContaining({
					referenceId,
					path,
					source: "/game/project.json",
				}),
			);
	});
});
