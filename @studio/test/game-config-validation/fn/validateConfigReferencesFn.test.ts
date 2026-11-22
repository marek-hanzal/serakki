// long-file: 1146 lines; validateConfigReferencesFn diagnostics: each scenario pins related reference families at their exact authored paths; the bulk is literal config fixtures.
import { describe, expect, it } from "vitest";

import { DefaultAtmosphereLighting } from "~studio/atmosphere-authoring/constant/DefaultAtmosphereLighting";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { readOutcomeRollsFn } from "~studio/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~studio/outcome/fn/readOutcomeSetsFn";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { StartSchema } from "~/game-start/schema/StartSchema";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
import {
	createLine,
	createOutput,
	createProducerItem,
	createRootSource,
	createSimpleItem,
	prepareRootSource,
	ValidationTestUids,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { timeConditions } from "~test/condition/support/timeConditions";

const Uids = {
	water: 101,
	producer: 102,
	bakery: 103,
	missingInput: 111,
	missingOutput: 112,
	missingReplacement: 113,
	missingInteractionItem: 114,
	missingCellItem: 115,
	missingOrderTarget: 116,
	missingBoardItem: 117,
	missingMoveTarget: 118,
	declaredGroup: 701,
	missingMemberGroup: 702,
	missingSelectorGroup: 703,
	missingCellGroup: 704,
	missingInteractionGroup: 705,
	missingAtmosphere: 302,
	otherAtmosphere: 303,
	otherPhase: 1401,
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
	missingAvailable: 1115,
	pattern: 1116,
	atmosphereRule: 1117,
	phaseRule: 1118,
	atmosphereOnlyRule: 1119,
	counterRule: 1120,
	daytime: 1111,
	daytimeRuleSet: 1112,
	nighttime: 1113,
	nighttimeRuleSet: 1114,
	firstLine: 602,
	secondLine: 604,
	line: 606,
	bakeryLine: 608,
	missingProduction: 610,
	interaction: 801,
	anyInteraction: 802,
	leafInterval: 901,
	missingInterval: 902,
	remoteSpace: 202,
	missingSpace: 203,
	missingPlaylist: 1301,
	missingCounter: 1501,
} as const;

const source = "/game/project.json";

const validateItems = (
	items: Record<number, unknown>,
	start: StartSchema.Type = {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: ValidationTestUids.initialSpace,
		initialSpaceUids: [
			ValidationTestUids.initialSpace,
		],
	},
) =>
	validateConfigReferencesFn(
		prepareRootSource(
			createRootSource({
				items,
				start,
			}),
		),
	);

const zeroChanceTime = {
	chance: 0,
	outcome: [
		{
			type: "time",
			timeOfDayMs: 0,
		},
	],
} as const;

const Entity = DiagnosticRecordEntityEnumSchema.enum;

/** One missing reference at its exact authored path. */
const missingFn = (reference: string, referenceId: number, ...path: Array<string | number>) =>
	expect.objectContaining({
		code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
		reference,
		referenceId,
		path,
	});

const readMissingFn = (diagnostics: ReturnType<typeof validateConfigReferencesFn>) =>
	diagnostics.filter(({ code }) => code === DiagnosticCodeEnumSchema.enum.ConfigMissingReference);

describe("validateConfigReferencesFn", () => {
	it("rejects unknown Group memberships and selectors at their exact authored identities", () => {
		const diagnostics = validateConfigReferencesFn(
			prepareRootSource(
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
							interactions: [
								{
									uid: Uids.interaction,
									on: "receive",
									selector: {
										type: "group",
										groupUid: Uids.missingInteractionGroup,
									},
									dragged: {
										type: "sequence",
										outcome: [],
									},
								},
							],
						},
					},
				}),
			),
		);
		expect(diagnostics).toEqual(
			expect.arrayContaining([
				missingFn(
					Entity.Group,
					Uids.missingInteractionGroup,
					"items",
					String(Uids.water),
					"interactions",
					0,
					"selector",
					"groupUid",
				),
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

	it("reports an Item Material reference at its authored field without treating it as Artwork", () => {
		const diagnostics = validateConfigReferencesFn(
			prepareRootSource(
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
			),
		);
		expect(diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				reference: DiagnosticRecordEntityEnumSchema.enum.Material,
				referenceId: Uids.waterMaterial,
				source,
				path: [
					"items",
					String(Uids.water),
					"artwork",
					"materialUid",
				],
			}),
		);
		expect(diagnostics).toEqual(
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

	it("reports missing Music, start, Space, Counter, selector and output references together", () => {
		const producer = createProducerItem({
			uid: Uids.producer,
			lines: [
				createLine({
					uid: Uids.line,
					input: [
						{
							type: "materials",
							query: {
								distance: "far",
								selector: {
									type: "item",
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
		});
		readOutcomeRollsFn(
			readOutcomeSetsFn(producer.production?.lines[0]?.outcome)?.[0],
		)[0]?.outcome.push(
			{
				type: "playlist",
				playlistUid: Uids.missingPlaylist,
			},
			{
				type: "time",
				timeOfDayMs: 43_200_000,
			},
			{
				type: "replace",
				itemUid: Uids.missingReplacement,
			},
			{
				type: "remove",
			},
			{
				type: "move",
				target: {
					type: "item",
					itemUid: Uids.missingMoveTarget,
				},
			},
			{
				type: "counter",
				counterUid: Uids.missingCounter,
				delta: 1,
			},
		);
		producer.interactions = [
			{
				uid: Uids.interaction,
				on: "apply",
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
									chance: 100,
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
									chance: 100,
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
		const root = createRootSource({
			items: {
				[producer.uid]: {
					...producer,
					counters: [
						{
							uid: Uids.missingCounter,
							initial: 1,
							min: 0,
						},
					],
					conditions: [
						{
							uid: Uids.counterRule,
							title: "Counted",
							root: {
								type: "counter",
								counterUid: Uids.missingCounter,
								min: 1,
							},
						},
					],
				},
			},
			start: {
				timeOfDayMs: 43_200_000,
				currentSpaceUid: Uids.missingSpace,
				initialSpaceUids: [
					ValidationTestUids.initialSpace,
					Uids.missingSpace,
				],
			},
		});
		root.value.spaces = root.value.spaces.map((space) => ({
			...space,
			atmosphereUid: Uids.missingAtmosphere,
			board: [
				{
					x: 0,
					y: 0,
					itemUid: Uids.missingBoardItem,
				},
			],
		}));
		root.value.music = {
			defaultPlaylistUid: Uids.missingPlaylist,
			playlists: {},
		};
		const missing = readMissingFn(validateConfigReferencesFn(prepareRootSource(root)));
		const itemPath = [
			"items",
			String(producer.uid),
		] as const;
		const lineOutcome = [
			...itemPath,
			"production",
			"lines",
			0,
			"outcome",
			"sets",
			0,
			"roll",
			0,
			"outcome",
		] as const;
		expect(missing).toHaveLength(14);
		expect(missing).toEqual(
			expect.arrayContaining([
				missingFn(Entity.Space, Uids.missingSpace, "start", "currentSpaceUid"),
				missingFn(Entity.Playlist, Uids.missingPlaylist, "music", "defaultPlaylistUid"),
				missingFn(Entity.Atmosphere, Uids.missingAtmosphere, "spaces", 0, "atmosphereUid"),
				missingFn(Entity.Item, Uids.missingBoardItem, "spaces", 0, "board", 0, "itemUid"),
				missingFn(Entity.Counter, Uids.missingCounter, ...itemPath, "counters", 0, "uid"),
				missingFn(
					Entity.Counter,
					Uids.missingCounter,
					...itemPath,
					"conditions",
					0,
					"root",
					"counterUid",
				),
				missingFn(Entity.Counter, Uids.missingCounter, ...lineOutcome, 6, "counterUid"),
				missingFn(
					Entity.Item,
					Uids.missingMoveTarget,
					...lineOutcome,
					5,
					"target",
					"itemUid",
				),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Playlist,
					referenceId: Uids.missingPlaylist,
					source,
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
				missingFn(Entity.Space, Uids.missingSpace, "start", "initialSpaceUids", 1),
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

	it("reports each Condition reference once at its authored Line, binding, set and leaf path", () => {
		const producer = createProducerItem({
			uid: Uids.producer,
			...timeConditions(Uids),
			lines: [
				{
					...createLine({
						uid: Uids.firstLine,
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
										chance: 100,
										outcome: [
											{
												subject: "item",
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
				{
					...createLine({
						uid: Uids.secondLine,
					}),
					available: Uids.missingAvailable,
					visible: Uids.missingCondition,
					runWhile: Uids.missingRun,
				},
				// A duplicate Line UID must not shift the authored index of the bindings above.
				createLine({
					uid: Uids.secondLine,
				}),
			],
		});
		producer.interactions = [
			{
				uid: Uids.interaction,
				on: "apply",
				selector: {
					type: "item",
					itemUid: producer.uid,
				},
				dragged: InteractionBranchSchema.parse({
					type: "roll-set",
					sets: [
						{
							type: "roll",
							available: Uids.missingInteractionSet,
							weight: 1,
							roll: [
								{
									chance: 100,
									outcome: [
										{
											type: "remove",
											available: Uids.missingInteractionLeaf,
										},
									],
								},
								{
									chance: 100,
									outcome: [
										{
											type: "item",
											subject: "self",
											placement: "drop",
										},
									],
								},
							],
						},
					],
				}),
			},
		];
		const diagnostics = validateItems({
			[producer.uid]: {
				...producer,
				interval: [
					{
						uid: Uids.leafInterval,
						intervalMs: 100,
						available: Uids.daytime,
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
										],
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
									zeroChanceTime,
								],
								weight: 2,
							},
							{
								type: "roll",
								roll: [
									zeroChanceTime,
								],
								available: Uids.missingCandidate,
								weight: 3,
							},
						],
					},
				],
			},
		});
		const itemPath = [
			"items",
			String(producer.uid),
		] as const;
		const expected = [
			{
				referenceId: Uids.missingSet,
				path: [
					"production",
					"lines",
					0,
					"outcome",
					"sets",
					0,
					"available",
				],
			},
			{
				referenceId: Uids.missingAvailable,
				path: [
					"production",
					"lines",
					1,
					"available",
				],
			},
			{
				referenceId: Uids.missingCondition,
				path: [
					"production",
					"lines",
					1,
					"visible",
				],
			},
			{
				referenceId: Uids.missingRun,
				path: [
					"production",
					"lines",
					1,
					"runWhile",
				],
			},
			{
				referenceId: Uids.missingLeaf,
				path: [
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
			},
			{
				referenceId: Uids.missingIntervalCondition,
				path: [
					"interval",
					1,
					"available",
				],
			},
			{
				referenceId: Uids.missingCandidate,
				path: [
					"interval",
					1,
					"sets",
					1,
					"available",
				],
			},
			{
				referenceId: Uids.missingInteractionSet,
				path: [
					"interactions",
					0,
					"dragged",
					"sets",
					0,
					"available",
				],
			},
			{
				referenceId: Uids.missingInteractionLeaf,
				path: [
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
			},
		];
		const conditions = diagnostics.filter(
			(diagnostic) =>
				diagnostic.code === DiagnosticCodeEnumSchema.enum.ConfigMissingReference &&
				diagnostic.reference === DiagnosticRecordEntityEnumSchema.enum.Condition,
		);
		expect(conditions).toHaveLength(expected.length);
		expect(conditions).toEqual(
			expect.arrayContaining(
				expected.map(({ referenceId, path }) =>
					expect.objectContaining({
						referenceId,
						source,
						path: [
							...itemPath,
							...path,
						],
					}),
				),
			),
		);
	});

	it("reports pattern cell selectors at their Condition Rule cell paths", () => {
		const missing = readMissingFn(
			validateItems({
				[Uids.water]: createSimpleItem({
					uid: Uids.water,
					conditions: [
						{
							uid: Uids.pattern,
							title: "Arrangement",
							root: {
								type: "pattern",
								not: false,
								cells: [
									{
										dx: -1,
										dy: 0,
										expect: "empty",
									},
									{
										dx: 1,
										dy: 0,
										expect: {
											type: "any",
										},
									},
									{
										dx: 0,
										dy: -1,
										expect: {
											type: "item",
											itemUid: Uids.missingCellItem,
										},
									},
									{
										dx: 0,
										dy: 1,
										expect: {
											type: "group",
											groupUid: Uids.missingCellGroup,
										},
									},
								],
							},
						},
					],
				}),
			}),
		);
		const cells = [
			"items",
			String(Uids.water),
			"conditions",
			0,
			"root",
			"cells",
		] as const;
		expect(missing).toEqual([
			missingFn(Entity.Item, Uids.missingCellItem, ...cells, 2, "expect", "itemUid"),
			missingFn(Entity.Group, Uids.missingCellGroup, ...cells, 3, "expect", "groupUid"),
		]);
	});

	it("resolves Atmosphere Rules, Outcomes and background Materials against their exact owners", () => {
		const [phase] = DefaultAtmosphereLighting.phases;
		const atmosphereRuleFn = (rule: Record<string, unknown>) => ({
			type: "atmosphere-phase",
			space: {
				type: "origin",
			},
			atmosphereUid: ValidationTestUids.defaultAtmosphere,
			...rule,
		});
		const root = createRootSource({
			items: {
				[Uids.water]: {
					...createSimpleItem({
						uid: Uids.water,
					}),
					conditions: [
						{
							uid: Uids.atmosphereRule,
							title: "Missing Atmosphere",
							root: atmosphereRuleFn({
								space: {
									type: "space",
									spaceUid: Uids.missingSpace,
								},
								atmosphereUid: Uids.missingAtmosphere,
								phaseUid: Uids.otherPhase,
							}),
						},
						{
							// The phase exists, but under another Atmosphere.
							uid: Uids.phaseRule,
							title: "Foreign phase",
							root: atmosphereRuleFn({
								phaseUid: Uids.otherPhase,
							}),
						},
						{
							uid: Uids.atmosphereOnlyRule,
							title: "Atmosphere only",
							root: atmosphereRuleFn({}),
						},
					],
					interval: [
						{
							uid: Uids.leafInterval,
							intervalMs: 100,
							type: "sequence",
							outcome: [
								{
									type: "atmosphere",
									durationMs: 60_000,
									atmosphereUid: Uids.missingAtmosphere,
								},
							],
						},
					],
				},
			},
		});
		root.value.atmospheres.push({
			uid: Uids.otherAtmosphere,
			title: "Other",
			lighting: {
				shadowCapacity: 1,
				phases: [
					{
						...phase,
						uid: Uids.otherPhase,
						frame: {
							...phase.frame,
							background: {
								visible: true,
								mode: "repeat",
								bloom: 1,
								materialUid: Uids.missingMaterial,
								scale: 2,
								illumination: {
									color: "#FFFFFF",
									intensity: 0.5,
								},
								maxBrightness: 1,
								saturation: 1,
							},
						},
					},
				],
			},
		});
		const missing = readMissingFn(validateConfigReferencesFn(prepareRootSource(root)));
		const ruleFn = (index: number) => [
			"items",
			String(Uids.water),
			"conditions",
			index,
			"root",
		];
		const intervalOutcome = [
			"items",
			String(Uids.water),
			"interval",
			0,
			"outcome",
			0,
		];
		const background = [
			"atmospheres",
			1,
			"lighting",
			"phases",
			0,
			"frame",
			"background",
		];
		expect(missing).toHaveLength(5);
		expect(missing).toEqual(
			expect.arrayContaining([
				missingFn(Entity.Atmosphere, Uids.missingAtmosphere, ...ruleFn(0), "atmosphereUid"),
				missingFn(Entity.Space, Uids.missingSpace, ...ruleFn(0), "space", "spaceUid"),
				missingFn(Entity.AtmospherePhase, Uids.otherPhase, ...ruleFn(1), "phaseUid"),
				missingFn(
					Entity.Atmosphere,
					Uids.missingAtmosphere,
					...intervalOutcome,
					"atmosphereUid",
				),
				missingFn(Entity.Material, Uids.missingMaterial, ...background, "materialUid"),
			]),
		);
	});

	it("checks Order Production on the exact query target and on every interaction Self", () => {
		const orderFn = (target: Record<string, unknown>, productionUid: number) => ({
			type: "order",
			target,
			productionUid,
		});
		const sequenceFn = (...outcome: unknown[]) => ({
			type: "sequence",
			outcome,
		});
		const bakery = {
			type: "query",
			itemUid: Uids.bakery,
			distance: "near-close",
		};
		const self = {
			type: "self",
		};
		const missing = readMissingFn(
			validateItems({
				[Uids.bakery]: createProducerItem({
					uid: Uids.bakery,
					title: "Bakery",
					lines: [
						createLine({
							uid: Uids.bakeryLine,
						}),
					],
				}),
				[Uids.producer]: {
					...createProducerItem({
						uid: Uids.producer,
						title: "Customer",
						lines: [
							createLine({
								uid: Uids.line,
								outcome: OutcomePlanSchema.parse(
									sequenceFn(
										orderFn(bakery, Uids.bakeryLine),
										orderFn(bakery, Uids.missingProduction),
										orderFn(
											{
												...bakery,
												itemUid: Uids.missingOrderTarget,
											},
											Uids.bakeryLine,
										),
									),
								),
							}),
						],
					}),
					interactions: [
						{
							// Dragged Self is the received Bakery, not the rule owner.
							uid: Uids.interaction,
							on: "receive",
							selector: {
								type: "item",
								itemUid: Uids.bakery,
							},
							dragged: sequenceFn(orderFn(self, Uids.line)),
						},
						{
							// A polymorphic Self must own the Line on every matching Item.
							uid: Uids.anyInteraction,
							on: "receive",
							selector: {
								type: "any",
							},
							dragged: sequenceFn(orderFn(self, Uids.bakeryLine)),
						},
					],
				},
			}),
		);
		const line = [
			"items",
			String(Uids.producer),
			"production",
			"lines",
			0,
			"outcome",
			"outcome",
		] as const;
		const interactions = [
			"items",
			String(Uids.producer),
			"interactions",
		] as const;
		expect(missing).toHaveLength(4);
		expect(missing).toEqual(
			expect.arrayContaining([
				missingFn(Entity.Production, Uids.missingProduction, ...line, 1, "productionUid"),
				missingFn(Entity.Item, Uids.missingOrderTarget, ...line, 2, "target", "itemUid"),
				...[
					Uids.line,
					Uids.bakeryLine,
				].map((productionUid, index) =>
					missingFn(
						Entity.Production,
						productionUid,
						...interactions,
						index,
						"dragged",
						"outcome",
						0,
						"productionUid",
					),
				),
			]),
		);
		expect(
			missing.filter(({ path }) => path[2] === "interactions").map(({ message }) => message),
		).toEqual([
			expect.stringContaining("Item Bakery"),
			expect.stringContaining("Item Customer"),
		]);
	});
});
