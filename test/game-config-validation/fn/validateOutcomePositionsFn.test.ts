import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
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

it("blocks compiler publication and supplies field-local form errors for Line and Merge origins outside the assigned Space", async () => {
	const outcome = OutcomeTableSchema.parse([
		{
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "item",
							itemUid: "producer",
							quantity: {
								min: 1,
								max: 1,
							},
							spaceUid: "target",
							position: {
								x: 2,
								y: 1,
							},
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	]);
	const item = ItemSchema.parse({
		...createSimpleItem("producer"),
		merge: [
			{
				action: "use",
				target: {
					type: "item",
					itemUid: "producer",
				},
				effect: "keep",
				outcome,
			},
		],
		lines: [
			createLine({
				outcome,
			}),
		],
		production: {
			maxQueueSize: 1,
			lines: [
				{
					uid: "line:test",
					lineUid: "line:test",
					runtimeMs: 0,
					default: false,
					ui: "default",
					show: "condition:always",
					hide: "condition:never",
				},
			],
		},
	});
	const compilation = await Effect.runPromise(
		compileGameSourcesFx([
			createRootSource({
				items: {
					producer: item,
				},
				spaces: [
					{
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
		]),
	);
	const diagnostics = compilation.diagnostics.filter(
		({ code }) => code === "outcome:position-invalid",
	);
	expect(
		diagnostics.map(({ path, source }) => ({
			path,
			source,
		})),
	).toEqual([
		{
			path: [
				"items",
				"producer",
				"lines",
				0,
				"outcome",
				0,
				"roll",
				0,
				"outcome",
				0,
				"position",
				"x",
			],
			source: "/game/game.json",
		},
		{
			path: [
				"items",
				"producer",
				"lines",
				0,
				"outcome",
				0,
				"roll",
				0,
				"outcome",
				0,
				"position",
				"y",
			],
			source: "/game/game.json",
		},
		{
			path: [
				"items",
				"producer",
				"merge",
				0,
				"outcome",
				0,
				"roll",
				0,
				"outcome",
				0,
				"position",
				"x",
			],
			source: "/game/game.json",
		},
		{
			path: [
				"items",
				"producer",
				"merge",
				0,
				"outcome",
				0,
				"roll",
				0,
				"outcome",
				0,
				"position",
				"y",
			],
			source: "/game/game.json",
		},
	]);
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
		lines: [
			createLine({
				outcome: OutcomeTableSchema.parse([
					{
						...constantOutcomeConditions,
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "item",
										itemUid: "producer",
										quantity: {
											min: 1,
											max: 1,
										},
										spaceUid: "target",
										position: {
											x: 2,
											y: 2,
										},
										...constantOutcomeConditions,
									},
								],
							},
						],
					},
				]),
			}),
		],
		production: {
			maxQueueSize: 1,
			lines: [
				{
					uid: "line:test",
					lineUid: "line:test",
					runtimeMs: 0,
					default: false,
					ui: "default",
					show: "condition:always",
					hide: "condition:never",
				},
			],
		},
	});
	const compilation = await Effect.runPromise(
		compileGameSourcesFx([
			createRootSource({
				items: {
					producer: item,
				},
			}),
		]),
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
