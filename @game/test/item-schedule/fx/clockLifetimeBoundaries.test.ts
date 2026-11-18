import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import {
	TemporaryMaterialTestUids as U,
	createTemporaryMaterialLifecycleTestConfig,
} from "./temporaryMaterialLifecycle.test/createTemporaryMaterialLifecycleTestConfig";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

it("ages Board phase and lifetime across a position change", async () => {
	const base = createTemporaryMaterialLifecycleTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		counters: [
			...base.counters,
			{
				uid: 501,
				title: "Completed pulses",
			},
		],
		start: {
			...base.start,
			currentSpaceUid: U.initial,
			initialSpaceUids: [
				...base.start.initialSpaceUids,
				U.initial,
			],
		},
		items: {
			...base.items,
			[U.temporary]: {
				...base.items[U.temporary],
				counters: [
					{
						uid: 501,
						min: 0,
						max: 100,
						initial: 0,
					},
				],
				interval: [
					{
						uid: U.interval,
						intervalMs: 100,
						type: "sequence",
						outcome: [
							{
								type: "counter",
								counterUid: 501,
								delta: 1,
							},
						],
					},
					{
						uid: U.phase,
						intervalMs: 600,
						type: "sequence",
						outcome: [],
					},
				],
			},
		},
	});
	const initial = config.spaces.find(({ uid }) => uid === U.initial);
	if (initial === undefined) throw new Error("Clock boundary fixture has no home.");
	initial.board = [
		{
			itemUid: U.owner,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.temporary,
			x: 1,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const prepared = prepareGameConfigFn(config);
				const engine = yield* createEngineFixtureFx({
					config: prepared,
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				const material = before.state.items.find(({ itemUid }) => itemUid === U.temporary);
				if (material === undefined)
					throw new Error("Clock boundary fixture has no material.");
				const control = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: before,
					},
				});
				expect(
					control.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "studio.relocateItem",
						payload: {
							itemId: material.id,
							location: {
								space: material.location.space,
								position: {
									x: 2,
									y: 0,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				for (const checkpoint of [
					engine.readCheckpointFn(),
					control.readCheckpointFn(),
				]) {
					const live = checkpoint.state.items.find(({ id }) => id === material.id);
					expect(live?.schedule).toEqual({
						[U.interval]: {
							remainingMs: 100,
						},
						[U.phase]: {
							remainingMs: 500,
						},
					});
					expect(live?.counters?.[501]?.value).toBe(1);
				}
				expect(
					before.state.items.find(({ id }) => id === material.id)?.schedule?.[U.phase]
						.remainingMs,
				).toBe(600);
			}),
		),
	);
});

it("explicitly removes a Board Clock owner without relocating its independent peers", async () => {
	const base = createTemporaryMaterialLifecycleTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		start: {
			...base.start,
			currentSpaceUid: U.initial,
			initialSpaceUids: [
				...base.start.initialSpaceUids,
				U.initial,
			],
		},
		items: {
			...base.items,
			[U.temporary]: {
				...base.items[U.temporary],
				production: {
					lines: [
						{
							...createLine({
								uid: U.buffer,
								input: [
									{
										type: "materials",
										query: {
											distance: "far",
											selector: {
												type: "item",
												itemUid: U.residue,
											},
										},
										quantity: 1,
									},
								],
							}),
							uid: U.buffer,
							runtimeMs: 0,
							ui: "default",
						},
					],
				},
				interval: [
					{
						uid: U.phase,
						intervalMs: 100,
						...{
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
					},
				],
			},
		},
	});
	const initial = config.spaces.find(({ uid }) => uid === U.initial);
	if (initial === undefined) throw new Error("Clock boundary fixture has no home.");
	initial.board = [
		{
			itemUid: U.owner,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.temporary,
			x: 1,
			y: 0,
		},
		{
			itemUid: U.residue,
			x: 2,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const prepared = prepareGameConfigFn(config);
				const engine = yield* createEngineFixtureFx({
					config: prepared,
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				const material = before.state.items.find(({ itemUid }) => itemUid === U.temporary);
				if (material === undefined)
					throw new Error("Clock boundary fixture has no material.");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const final = engine.readCheckpointFn();
				expect(final.state.items.some(({ id }) => id === material.id)).toBe(false);
				expect(
					final.state.items.find(({ itemUid }) => itemUid === U.residue)?.location,
				).toEqual({
					space: material.location.space,
					position: {
						x: 2,
						y: 0,
					},
				});
			}),
		),
	);
});
