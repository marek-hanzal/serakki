import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readSpaceInstanceIdFn } from "~test/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { InventoryTestUids as U } from "~test/space/support/inventoryTestConfig";
import { fixtureFn, ItemOutcomeSpaceUids as S } from "./itemOutcomeSpace.test/fixture";

it("remote output drops around the destination center while navigation and rules retain their own origins", async () => {
	const { config, checkpoint } = fixtureFn();
	const owner = checkpoint.state.items[0]!;
	const blocker = checkpoint.state.items[1]!;
	config.spaces[0]!.width = 9;
	config.items[U.upgrade]!.interactions = [
		{
			uid: 304,
			on: "receive",
			selector: {
				type: "any",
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
										type: "item",
										subject: "self",
										placement: "drop",
										destination: {
											type: "space",
											spaceUid: U.home,
										},
									},
								],
							},
						],
					},
				],
			},
		},
	];
	checkpoint.state.items = checkpoint.state.items.filter(
		({ id }) => id === owner.id || id === blocker.id,
	);
	const output = readOutcomeRollsFn(
		readOutcomeSetsFn(config.items[U.warehouse]!.production!.lines[0]!.outcome!)[0]!,
	)[0]!.outcome;
	output.unshift({
		type: "space",
		space: {
			type: "space",
			spaceUid: U.room9,
		},
	});
	const remote = output.find(
		(outcome) =>
			outcome.type === "item" &&
			typeof outcome.destination === "object" &&
			outcome.destination.type === "space" &&
			outcome.destination.spaceUid === U.room,
	);
	if (remote?.type !== "item") throw new Error("Expected remote Item outcome");
	Object.assign(remote, {
		available: S.atOrigin,
	});
	const runtime = await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: S.produce,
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
				return engine.readCheckpointFn().state;
			}),
		),
	);
	expect(runtime.jobs).toEqual([]);
	expect(runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.room9,
		}),
	);
	const room = readSpaceInstanceIdFn({
		spaces: runtime.spaces,
		spaceUid: U.room,
	});
	expect(
		runtime.items.filter(({ itemUid }) => itemUid === U.token).map(({ location }) => location),
	).toEqual([
		{
			space: room,
			position: {
				x: 4,
				y: 0,
			},
		},
		{
			space: room,
			position: {
				x: 3,
				y: 0,
			},
		},
	]);
});

it("keeps the whole multi-space completion pending, persists it, and retries on the target Board", async () => {
	const { config, checkpoint } = fixtureFn();
	const owner = checkpoint.state.items[0]!;
	const blocker = checkpoint.state.items[2]!;
	config.spaces[0]!.width = 4;
	config.spaces[0]!.mask = [
		{
			x: 3,
			y: 0,
		},
	];
	const output = readOutcomeRollsFn(
		readOutcomeSetsFn(config.items[U.warehouse]!.production!.lines[0]!.outcome!)[0]!,
	)[0]!.outcome;
	const positioned = output[1]!;
	if (positioned.type !== "item" || positioned.subject !== "item")
		throw new Error("Expected Item outcome");
	const { destination: _, ...spawn } = positioned;
	output[1] = {
		...spawn,
		placement: "drop",
		target: {
			type: "position",
			spaceUid: U.room,
			x: 0,
			y: 0,
		},
	};
	const runtime = await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const prepared = prepareGameConfigFn(config);
				const engine = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: S.produce,
						},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				const attempt = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(attempt.outcome.kind).toBe("ok");
				expect(attempt.events).toEqual([]);
				const saved = engine.readCheckpointFn();
				expect(saved.state.jobs).toHaveLength(1);
				expect(saved.state.jobs[0]?.remainingMs).toBe(0);
				expect(saved.state.items).toEqual(before.state.items);
				const restored = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: saved,
					},
				});
				expect(restored.readCheckpointFn()).toEqual(saved);
				expect(
					restored.commandFn({
						op: "cheat.removeItem",
						payload: {
							origin: {
								kind: "tool",
							},
							item: {
								itemId: blocker.id,
								revision: blocker.revision,
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				return restored.readCheckpointFn().state;
			}),
		),
	);
	expect(runtime.jobs).toEqual([]);
	expect(runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.home,
		}),
	);
	expect(runtime.previousSpace).toBeUndefined();
	const room = readSpaceInstanceIdFn({
		spaces: runtime.spaces,
		spaceUid: U.room,
	});
	expect(
		runtime.items.filter(({ itemUid }) => itemUid === U.token).map(({ location }) => location),
	).toEqual([
		{
			space: room,
			position: {
				x: 1,
				y: 0,
			},
		},
		{
			space: room,
			position: {
				x: 2,
				y: 0,
			},
		},
	]);
	expect(
		runtime.items.find(
			({ id, itemUid }) =>
				itemUid === U.upgrade &&
				!checkpoint.state.items.some((original) => original.id === id),
		)?.location,
	).toEqual({
		space: readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.home,
		}),
		position: {
			x: 1,
			y: 0,
		},
	});
});

it("places random output on the addressed Board after navigation while rules keep the owner origin", async () => {
	const { config, checkpoint } = fixtureFn();
	const owner = checkpoint.state.items[0]!;
	checkpoint.state.items = checkpoint.state.items.filter(({ id }) => id === owner.id);
	const output = readOutcomeRollsFn(
		readOutcomeSetsFn(config.items[U.warehouse]!.production!.lines[0]!.outcome!)[0]!,
	)[0]!.outcome;
	output.shift();
	const remote = output[0]!;
	if (remote.type !== "item") throw new Error("Expected Item outcome");
	remote.placement = "random";
	Object.assign(remote, {
		available: S.atOrigin,
	});
	output.unshift({
		type: "space",
		space: {
			type: "space",
			spaceUid: U.room9,
		},
	});
	const runtime = await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: S.produce,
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
				return engine.readCheckpointFn().state;
			}),
		),
	);
	expect(runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaces: runtime.spaces,
			spaceUid: U.room9,
		}),
	);
	expect(runtime.jobs).toEqual([]);
	const tokens = runtime.items.filter(({ itemUid }) => itemUid === U.token);
	expect(tokens).toHaveLength(2);
	for (const { location } of tokens) {
		expect(location).toMatchObject({
			space: readSpaceInstanceIdFn({
				spaces: runtime.spaces,
				spaceUid: U.room,
			}),
		});
		expect(location.position.x).toBeGreaterThanOrEqual(0);
		expect(location.position.x).toBeLessThan(3);
		expect(location.position.y).toBe(0);
	}
});
