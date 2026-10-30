import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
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
		compileGameSourcesFx([
			createRootSource({
				items,
				start,
			}),
		]),
	);

const unitsInput = (itemUid: string) => ({
	type: "units" as const,
	query: {
		distance: "close" as const,
		selector: {
			type: "item" as const,
			itemUid,
		},
	},
	units: {
		from: "target" as const,
		cost: 1,
	},
});

describe("completed config reference validation", () => {
	it("reports an Item Material reference at its authored composition slot without treating it as Artwork", async () => {
		const result = await Effect.runPromise(
			compileGameSourcesFx([
				createRootSource({
					items: {
						water: createSimpleItem("water"),
					},
					materials: [],
				}),
			]),
		);
		expect(result.diagnostics).toContainEqual(
			expect.objectContaining({
				code: DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
				reference: DiagnosticRecordEntityEnumSchema.enum.Material,
				referenceId: "artwork:water",
				source: "/game/game.json",
				path: [
					"items",
					"water",
					"artwork",
					"default",
					0,
				],
			}),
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
						quantity: {
							min: 1,
							max: 1,
						},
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
		producer.lines[0]?.outcome?.[0]?.roll[0]?.outcome.push(
			{
				type: "playlist",
				playlistUid: "playlist:missing",
				rules: [],
			},
			{
				type: "playlist",
				rules: [],
			},
			{
				type: "stack",
				itemUid: "item:missing-stack-form",
				rules: [
					{
						type: "enable",
						when: [
							{
								type: "in-stack",
							},
						],
					},
				],
			},
			{
				type: "restore",
				rules: [],
			},
		);
		producer.merge = [
			{
				action: "consume",
				target: {
					type: "item",
					itemUid: producer.uid,
				},
				effect: "stack",
				result: "item:missing-merge-form",
			},
		];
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
					source: "/game/game.json",
					path: [
						"items",
						producer.uid,
						"lines",
						0,
						"outcome",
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
					referenceId: "item:missing-stack-form",
					path: [
						"items",
						producer.uid,
						"lines",
						0,
						"outcome",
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
					referenceId: "item:missing-merge-form",
					path: [
						"items",
						producer.uid,
						"merge",
						0,
						"result",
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

	it("reports selectors authored by Space requirements and availability rules", async () => {
		const portal = {
			...createItemBase("item:portal"),

			lines: [
				createLine({
					default: true,
					input: [
						unitsInput("item:missing-units"),
					],
					outcome: [
						{
							weight: 1,
							rules: [],
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "space",
											space: {
												type: "space",
												spaceUid: "remote",
											},
											rules: [
												{
													type: "enable" as const,
													when: [
														{
															type: "exists" as const,
															query: {
																distance: "far",
																selector: {
																	type: "item" as const,
																	itemUid: "item:missing-rule",
																},
															},
														},
													],
												},
											],
										},
									],
								},
							],
						},
					],
				}),
			],
		};
		const result = await compileItems({
			[portal.uid]: portal,
		});
		const missing = result.diagnostics.filter(
			({ code }) => code === DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
		);
		expect(missing).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					referenceId: "item:missing-units",
				}),
				expect.objectContaining({
					referenceId: "item:missing-rule",
				}),
			]),
		);
	});

	it("preserves authored indices while validating every Line rule kind", async () => {
		const producer = createProducerItem({
			id: "item:producer",
			lines: [
				{
					...createLine({}),
					rules: [
						{
							type: "enable" as const,
							when: [
								{
									type: "exists" as const,
									query: {
										distance: "far",
										selector: {
											type: "item" as const,
											itemUid: "item:producer",
										},
									},
								},
							],
						},
						{
							type: "show" as const,
							when: [
								{
									type: "exists" as const,
									query: {
										distance: "far",
										selector: {
											type: "item" as const,
											itemUid: "item:missing-rule",
										},
									},
								},
							],
						},
					],
				},
			],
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
					"rules",
					1,
					"when",
					0,
					"query",
					"selector",
					"itemUid",
				],
				referenceId: "item:missing-rule",
			}),
		);
	});

	it("validates selectors authored in output set rules", async () => {
		const producer = createProducerItem({
			id: "item:producer",
			lines: [
				{
					...createLine({}),
					outcome: [
						{
							weight: 1,
							rules: [
								{
									type: "enable",
									when: [
										{
											type: "exists",
											query: {
												distance: "far",
												selector: {
													type: "item",
													itemUid: "item:missing-set-rule",
												},
											},
										},
									],
								},
							],
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "item",
											itemUid: "item:producer",
											quantity: {
												min: 1,
												max: 1,
											},
											placement: "drop",
											rules: [],
										},
									],
								},
							],
						},
					],
				},
			],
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
					0,
					"rules",
					0,
					"when",
					0,
					"query",
					"selector",
					"itemUid",
				],
				referenceId: "item:missing-set-rule",
			}),
		);
	});
});
