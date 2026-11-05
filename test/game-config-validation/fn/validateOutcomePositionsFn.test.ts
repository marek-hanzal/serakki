import { Effect } from "effect";
import { expect, it } from "vitest";
import { compileGameSourceFx } from "~/game-config-compiler/fx/compileGameSourceFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { prepareItemForSaveFn } from "~/item-authoring/fn/prepareItemForSaveFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import {
	createLine,
	createRootSource,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

it("blocks compiler publication and supplies field-local form errors for Line and Apply/Receive origins outside the assigned Space", async () => {
	const outcome = OutcomeTableSchema.parse({
		type: "sequence",
		outcome: [
			{
				subject: "item",
				type: "item",
				itemUid: "producer",
				quantity: {
					min: 1,
					max: 1,
				},
				destination: {
					type: "space",
					spaceUid: "target",
				},
				position: {
					x: 2,
					y: 1,
				},
			},
		],
	});
	const item = ItemSchema.parse({
		...createSimpleItem("producer"),
		interactions: [
			{
				uid: "interaction:position",
				on: "apply",
				selector: {
					type: "item",
					itemUid: "producer",
				},
				dragged: [
					{
						line: createLine({
							uid: "line:test:interaction",
							outcome,
						}),
						weight: 1,
					},
				],
			},
		],
		interval: {
			intervalMs: 100,
			lines: [
				createLine({
					outcome,
				}),
			].map((line) => ({
				line,
				weight: 1,
			})),
		},
		production: {
			maxQueueSize: 1,
			lines: [
				{
					uid: "line:test",
					line: createLine({
						uid: "line:test:production",
						outcome,
					}),
					runtimeMs: 0,
					default: false,
					ui: "default",
				},
			],
		},
	});
	const compilation = await Effect.runPromise(
		compileGameSourceFx(
			createRootSource({
				items: {
					producer: item,
				},
				spaces: [
					{
						conditions: [],

						atmosphereUid: "atmosphere:default",
						mask: [],
						uid: "target",
						title: "Target",
						width: 2,
						height: 1,
						board: [],
					},
				],
				start: {
					time: 720,
					currentSpaceUid: "target",
					initialSpaceUids: [
						"target",
					],
				},
			}),
		),
	);
	const diagnostics = compilation.diagnostics.filter(
		({ code }) => code === "outcome:position-invalid",
	);
	expect(
		diagnostics.map(({ path, source }) => ({
			path,
			source,
		})),
	).toEqual(
		[
			[
				"production",
				"lines",
				0,
				"line",
			],
			[
				"interactions",
				0,
				"dragged",
				0,
				"line",
			],
			[
				"interval",
				"lines",
				0,
				"line",
			],
		].flatMap((prefix) =>
			[
				"x",
				"y",
			].map((axis) => ({
				path: [
					"items",
					"producer",
					...prefix,
					"outcome",
					"outcome",
					0,
					"position",
					axis,
				],
				source: "/game/project.json",
			})),
		),
	);

	await expect(Effect.runPromise(assertGameConfigValidFx(compilation))).rejects.toThrow();
	if (compilation.config === undefined)
		throw new Error("Expected structurally admitted configuration.");
	const prepared = prepareItemForSaveFn({
		candidate: item,
		config: prepareGameConfigFn(compilation.config),
	});
	expect(prepared.success).toBe(false);
	if (prepared.success) throw new Error("Expected form rejection.");
	expect(prepared.issues.map(({ path }) => path)).toEqual(
		diagnostics.map(({ path }) => path.slice(2)),
	);
});

it("rejects a missing named destination instead of applying the project dimension preset", async () => {
	const item = ItemSchema.parse({
		...createSimpleItem("producer"),
		interval: {
			intervalMs: 100,
			lines: [
				createLine({
					outcome: OutcomeTableSchema.parse({
						type: "roll-set",
						sets: [
							{
								type: "roll",
								roll: [
									{
										chance: 1,
										outcome: [
											{
												subject: "item" as const,
												type: "item",
												itemUid: "producer",
												quantity: {
													min: 1,
													max: 1,
												},
												destination: {
													type: "space",
													spaceUid: "target",
												},
												position: {
													x: 2,
													y: 2,
												},
											},
										],
									},
								],
							},
						],
					}),
				}),
			].map((line) => ({
				line,
				weight: 1,
			})),
		},
		production: {
			maxQueueSize: 1,
			lines: [
				{
					uid: "line:test",
					line: createLine({
						uid: "line:test:production",
					}),
					runtimeMs: 0,
					default: false,
					ui: "default",
				},
			],
		},
	});
	const compilation = await Effect.runPromise(
		compileGameSourceFx(
			createRootSource({
				items: {
					producer: item,
				},
			}),
		),
	);
	expect(
		compilation.diagnostics.filter(({ code }) => code === "outcome:position-invalid"),
	).toEqual([]);
	expect(compilation.diagnostics).toContainEqual(
		expect.objectContaining({
			code: "config:missing-reference",
			reference: "space",
			referenceId: "target",
		}),
	);
	await expect(Effect.runPromise(assertGameConfigValidFx(compilation))).rejects.toMatchObject({
		_tag: "GameValidationError",
	});
});
