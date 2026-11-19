import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { compileGameSourceFx } from "~studio/game-config-compiler/fx/compileGameSourceFx";
import { assertGameConfigValidFx } from "~studio/game-config-compiler/fx/assertGameConfigValidFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { prepareItemForSaveFn } from "~studio/item-authoring/fn/prepareItemForSaveFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	createLine,
	createRootSource,
	createSimpleItem,
	ValidationTestUids,
} from "~test/game-config-validation/support/gameValidationTestSource";

const Uids = {
	producer: 101,
	targetSpace: 202,
	interaction: 801,
	interval: 901,
	embeddedLine: 601,
	line: 602,
} as const;

it("blocks compiler publication and supplies field-local form errors for Line and Apply/Receive origins outside the assigned Space", async () => {
	const outcome = OutcomePlanSchema.parse({
		type: "sequence",
		outcome: [
			{
				subject: "item",
				type: "item",
				itemUid: Uids.producer,
				quantity: {
					min: 1,
					max: 1,
				},
				target: {
					type: "position",
					spaceUid: Uids.targetSpace,
					x: 2,
					y: 1,
				},
			},
		],
	});
	const item = ItemSchema.parse({
		...createSimpleItem({
			uid: Uids.producer,
		}),
		interactions: [
			{
				uid: Uids.interaction,
				on: "apply",
				selector: {
					type: "item",
					itemUid: Uids.producer,
				},
				dragged: InteractionBranchSchema.parse(outcome),
			},
		],
		interval: [
			{
				uid: Uids.interval,
				intervalMs: 100,
				...outcome,
			},
		],
		production: {
			lines: [
				{
					...createLine({
						uid: Uids.embeddedLine,
						outcome,
					}),
					uid: Uids.line,
					runtimeMs: 0,
					ui: "default",
				},
			],
		},
	});
	const compilation = await Effect.runPromise(
		compileGameSourceFx(
			createRootSource({
				items: {
					[Uids.producer]: item,
				},
				spaces: [
					{
						atmosphereUid: ValidationTestUids.defaultAtmosphere,
						mask: [],
						uid: Uids.targetSpace,
						title: "Target",
						width: 2,
						height: 1,
						board: [],
					},
				],
				start: {
					time: 720,
					currentSpaceUid: Uids.targetSpace,
					initialSpaceUids: [
						Uids.targetSpace,
					],
				},
			}),
		).pipe(Effect.provide(TestEngineImageLayer)),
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
				"outcome",
			],
			[
				"interval",
				0,
			],
			[
				"interactions",
				0,
				"dragged",
			],
		].flatMap((prefix) =>
			[
				"x",
				"y",
			].map((axis) => ({
				path: [
					"items",
					String(Uids.producer),
					...prefix,
					"outcome",
					0,
					"target",
					axis,
				],
				source: "/game/project.json",
			})),
		),
	);

	await expect(
		Effect.runPromise(
			assertGameConfigValidFx(compilation).pipe(Effect.provide(TestEngineImageLayer)),
		),
	).rejects.toThrow();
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
		...createSimpleItem({
			uid: Uids.producer,
		}),
		interval: [
			{
				uid: Uids.interval,
				intervalMs: 100,
				...OutcomePlanSchema.parse({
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
											itemUid: Uids.producer,
											quantity: {
												min: 1,
												max: 1,
											},
											target: {
												type: "position",
												spaceUid: Uids.targetSpace,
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
			},
		],
		production: {
			lines: [
				{
					...createLine({
						uid: Uids.embeddedLine,
					}),
					uid: Uids.line,
					runtimeMs: 0,
					ui: "default",
				},
			],
		},
	});
	const compilation = await Effect.runPromise(
		compileGameSourceFx(
			createRootSource({
				items: {
					[Uids.producer]: item,
				},
			}),
		).pipe(Effect.provide(TestEngineImageLayer)),
	);
	expect(
		compilation.diagnostics.filter(({ code }) => code === "outcome:position-invalid"),
	).toEqual([]);
	expect(compilation.diagnostics).toContainEqual(
		expect.objectContaining({
			code: "config:missing-reference",
			reference: "space",
			referenceId: Uids.targetSpace,
		}),
	);
	await expect(
		Effect.runPromise(
			assertGameConfigValidFx(compilation).pipe(Effect.provide(TestEngineImageLayer)),
		),
	).rejects.toMatchObject({
		_tag: "GameValidationError",
	});
});
