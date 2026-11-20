// long-file: 679 lines; one reference validator: each scenario pins one reference family at its authored paths, and the bulk is literal Item fixtures.
import { describe, expect, it } from "vitest";

import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { StartSchema } from "~/game-start/schema/StartSchema";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";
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
	missingInput: 111,
	missingOutput: 112,
	missingReplacement: 113,
	missingInteractionItem: 114,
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
	daytimeRuleSet: 1112,
	nighttime: 1113,
	nighttimeRuleSet: 1114,
	firstLine: 602,
	secondLine: 604,
	line: 606,
	interaction: 801,
	leafInterval: 901,
	missingInterval: 902,
	remoteSpace: 202,
	missingSpace: 203,
	missingPlaylist: 1301,
} as const;

const source = "/game/project.json";

const validateItems = (
	items: Record<number, unknown>,
	start: StartSchema.Type = {
		time: 720,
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
			time: 0,
		},
	],
} as const;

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
						},
					},
				}),
			),
		);
		expect(diagnostics).toEqual(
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

	it("reports missing start, selector, and output item references together", () => {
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
		const missing = validateItems(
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
		).filter(({ code }) => code === DiagnosticCodeEnumSchema.enum.ConfigMissingReference);
		expect(missing).toHaveLength(6);
		expect(missing).toEqual(
			expect.arrayContaining([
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
										chance: 1,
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
									chance: 1,
									outcome: [
										{
											type: "remove",
											available: Uids.missingInteractionLeaf,
										},
									],
								},
								{
									chance: 1,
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
});
