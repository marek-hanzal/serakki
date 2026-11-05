import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourceFx } from "~/game-config-compiler/fx/compileGameSourceFx";
import type { StartSchema } from "~/game-start/schema/StartSchema";
import {
	createLine,
	createOutput,
	createProducerItem,
	createRootSource,
	createSimpleItem,
	createItemBase,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";

const compileItems = (
	items: Record<string, unknown>,
	start: StartSchema.Type = {
		time: 720,
		currentSpaceUid: "initial",
		initialSpaceUids: [
			"initial",
		],
	},
) =>
	Effect.runPromise(
		compileGameSourceFx(
			createRootSource({
				items,
				start,
			}),
		),
	);

const materialInput = (itemUid: string) => ({
	type: "materials" as const,
	mode: "consume" as const,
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
	it("reports an Item Material reference at its authored field without treating it as Artwork", async () => {
		const result = await Effect.runPromise(
			compileGameSourceFx(
				createRootSource({
					items: {
						water: {
							...createSimpleItem("water"),
							artwork: {
								materialUid: "artwork:water",
								scale: 1,
								alternatives: [
									{
										conditionUid: "missing-condition",
										materialUid: "missing-material",
									},
								],
							},
						},
					},
					materials: [],
				}),
			),
		);
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				reference: DiagnosticRecordEntityEnumSchema.enum.Material,
				referenceId: "artwork:water",
				source: "/game/project.json",
				path: [
					"items",
					"water",
					"artwork",
					"materialUid",
				],
			}),
		);
		expect(result.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Material,
					referenceId: "missing-material",
					path: [
						"items",
						"water",
						"artwork",
						"alternatives",
						0,
						"materialUid",
					],
				}),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
					referenceId: "missing-condition",
					path: [
						"items",
						"water",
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
			"item:key": createSimpleItem("item:embedded"),
		});

		expect(result.diagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.ConfigKeyUidMismatch,
					entity: DiagnosticRecordEntityEnumSchema.enum.Item,
					key: "item:key",
					uid: "item:embedded",
				}),
			]),
		);
	});

	it("reports missing start, selector, and output item references together", async () => {
		const producer = {
			...createProducerItem({
				id: "item:producer",
				input: [
					{
						type: "materials" as const,
						query: {
							distance: "far",
							selector: {
								type: "item" as const,
								itemUid: "item:missing-input",
							},
						},
						quantity: 1,
						mode: "consume" as const,
					},
				],
				outcome: createOutput([
					{
						itemUid: "item:missing-output",
					},
				]),
			}),
		};
		readOutcomeRollsFn(readOutcomeSetsFn(producer.lines[0]?.outcome)?.[0])[0]?.outcome.push(
			{
				type: "playlist",
				playlistUid: "playlist:missing",
				...constantOutcomeConditions,
			},
			{
				type: "playlist",
				...constantOutcomeConditions,
			},
			{
				type: "replace",
				itemUid: "item:missing-replacement",
				...constantOutcomeConditions,
			},
			{
				type: "remove",
				...constantOutcomeConditions,
			},
		);
		producer.interactions = [
			{
				uid: "interaction:3185109c54ec656e48b6e923",
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: producer.uid,
				},
				dragged: [
					{
						lineUid: "interaction-line:3185109c54ec656e48b6e923:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "interaction-line:3185109c54ec656e48b6e923:target",
						weight: 1,
					},
				],
			},
		];
		producer.lines.push(
			{
				uid: "interaction-line:3185109c54ec656e48b6e923:dragged",
				title: "dragged Apply/Receive",
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: {
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							enable: "condition:always",
							disable: "condition:never",
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "remove",
											enable: "condition:always",
											disable: "condition:never",
										},
									],
								},
							],
						},
					],
				},
			},
			{
				uid: "interaction-line:3185109c54ec656e48b6e923:target",
				title: "target Apply/Receive",
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: {
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							enable: "condition:always",
							disable: "condition:never",
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "replace",
											itemUid: "item:missing-interaction-form",
											enable: "condition:always",
											disable: "condition:never",
										},
									],
								},
							],
						},
					],
				},
			},
		);
		const result = await compileItems(
			{
				[producer.uid]: producer,
			},
			{
				time: 720,
				currentSpaceUid: "initial",
				initialSpaceUids: [
					"template:missing",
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
					referenceId: "playlist:missing",
					source: "/game/project.json",
					path: [
						"items",
						producer.uid,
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
					referenceId: "template:missing",
				}),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					referenceId: "item:missing-replacement",
					path: [
						"items",
						producer.uid,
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
					referenceId: "item:missing-interaction-form",
					path: [
						"items",
						producer.uid,
						"lines",
						2,
						"outcome",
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
					referenceId: "item:missing-input",
				}),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					referenceId: "item:missing-output",
				}),
			]),
		);
	});

	it("reports material selectors and leaf Outcome Condition references at their authored paths", async () => {
		const portal = {
			...createItemBase("item:portal"),
			lines: [
				createLine({
					input: [
						materialInput("item:missing-material"),
					],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								...constantOutcomeConditions,
								roll: [
									{
										chance: 0,
										outcome: [
											{
												type: "space",
												space: {
													type: "space",
													spaceUid: "remote",
												},
												...constantOutcomeConditions,
												enable: "condition:missing-leaf",
											},
											{
												type: "item",
												subject: "item",
												itemUid: "item:missing-output",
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
				}),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:test",
						lineUid: "line:test",
						runtimeMs: 0,
						default: true,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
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
					referenceId: "item:missing-material",
				}),
				expect.objectContaining({
					reference: DiagnosticRecordEntityEnumSchema.enum.Item,
					referenceId: "item:missing-output",
					path: [
						"items",
						portal.uid,
						"lines",
						0,
						"outcome",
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
					referenceId: "condition:missing-leaf",
					path: [
						"items",
						portal.uid,
						"lines",
						0,
						"outcome",
						"sets",
						0,
						"roll",
						0,
						"outcome",
						0,
						"enable",
					],
				}),
			]),
		);
	});

	it("preserves authored Line and binding indices while validating Condition and Influence references", async () => {
		const producer = createProducerItem({
			id: "item:producer",
			lines: [
				createLine({
					uid: "line:first",
				}),
				{
					...createLine({
						uid: "line:second",
					}),
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:first",
						lineUid: "line:first",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: "line:second",
						lineUid: "line:second",
						runtimeMs: 0,
						default: false,
						ui: "default",
						show: "condition:missing",
						hide: "condition:never",
						influences: [
							{
								uid: "influence:first",
								title: "First",
								conditionUid: "condition:always",
								modifier: {
									type: "counter-adjustment",
									bound: "min",
									adjust: 1,
								},
							},
							{
								uid: "influence:second",
								title: "Second",
								conditionUid: "condition:second-missing",
								modifier: {
									type: "duration-multiplier",
									multiplier: 1,
								},
							},
						],
					},
				],
			},
		});
		const result = await compileItems({
			[producer.uid]: {
				...producer,
				reactions: [
					{
						uid: "reaction:valid",
						title: "Valid",
						conditionUid: "condition:always",
						lines: [
							{
								lineUid: "line:first",
								weight: 1,
							},
						],
					},
					{
						uid: "reaction:missing",
						title: "Missing",
						conditionUid: "condition:missing-reaction",
						lines: [
							{
								lineUid: "line:first",
								weight: 2,
							},
							{
								lineUid: "line:missing-reaction",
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
					producer.uid,
					"production",
					"lines",
					1,
					"show",
				],
				referenceId: "condition:missing",
			}),
		);
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
				referenceId: "condition:second-missing",
				source: "/game/project.json",
				path: [
					"items",
					producer.uid,
					"production",
					"lines",
					1,
					"influences",
					1,
					"conditionUid",
				],
			}),
		);
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.InfluenceIncompatible,
				referenceId: "influence:first",
				path: [
					"items",
					producer.uid,
					"production",
					"lines",
					1,
					"influences",
					0,
				],
			}),
		);
		for (const [field, referenceId] of [
			[
				"conditionUid",
				"condition:missing-reaction",
			],
			[
				"lineUid",
				"line:missing-reaction",
			],
		] as const)
			expect(result.diagnostics).toContainEqual(
				expect.objectContaining({
					code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
					source: "/game/project.json",
					path: [
						"items",
						producer.uid,
						"reactions",
						1,
						...(field === "lineUid"
							? [
									"lines",
									1,
									field,
								]
							: [
									field,
								]),
					],
					referenceId,
				}),
			);
	});

	it("preserves set and leaf Condition reference paths across standalone and Apply/Receive-bound Lines", async () => {
		const producer = createProducerItem({
			id: "item:producer",
			lines: [
				{
					...createLine({}),
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								weight: 1,
								...constantOutcomeConditions,
								disable: "condition:missing-set",
								roll: [
									{
										chance: 1,
										outcome: [
											{
												subject: "item" as const,
												type: "item",
												itemUid: "item:producer",
												quantity: {
													min: 1,
													max: 1,
												},
												placement: "drop",
												...constantOutcomeConditions,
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
				uid: "interaction:2907f5d19b5e0ef06bea24dd",
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: producer.uid,
				},
				dragged: [
					{
						lineUid: "interaction-line:2907f5d19b5e0ef06bea24dd:dragged",
						weight: 1,
					},
				],
			},
		];
		producer.lines.push({
			uid: "interaction-line:2907f5d19b5e0ef06bea24dd:dragged",
			title: "dragged Apply/Receive",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: OutcomeTableSchema.parse({
				type: "roll-set",
				sets: {
					type: "roll-set",
					sets: [
						{
							type: "roll",
							...constantOutcomeConditions,
							enable: "condition:missing-interaction-set",
							weight: 1,
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "remove",
											...constantOutcomeConditions,
											disable: "condition:missing-interaction-leaf",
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
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				})),
			}),
		});
		const result = await compileItems({
			[producer.uid]: producer,
		});

		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				path: [
					"items",
					producer.uid,
					"lines",
					0,
					"outcome",
					"sets",
					0,
					"disable",
				],
				reference: DiagnosticRecordEntityEnumSchema.enum.Condition,
				referenceId: "condition:missing-set",
			}),
		);
		for (const [referenceId, path] of [
			[
				"condition:missing-interaction-set",
				[
					"items",
					producer.uid,
					"lines",
					1,
					"outcome",
					"sets",
					0,
					"enable",
				],
			],
			[
				"condition:missing-interaction-leaf",
				[
					"items",
					producer.uid,
					"lines",
					1,
					"outcome",
					"sets",
					0,
					"roll",
					0,
					"outcome",
					0,
					"disable",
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
