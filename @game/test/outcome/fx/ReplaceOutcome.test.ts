import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { config, replacement, selfOrder, laterSelfOutcomes } from "./ReplaceOutcome.test/fixture";
import { order, OrderTestUids as O } from "./OrderOutcome.test/fixture";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
const setupFx = Effect.fn(function* (
	current: typeof config,
	rolls: readonly (readonly OutcomeSchema.Type[])[],
	full = false,
	counter?: z.infer<typeof CounterStateSchema>,
) {
	const home = current.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Replacement fixture lost its home.");
	home.board = [
		{
			itemUid: U.water,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.tool,
			x: 0,
			y: 1,
		},
		{
			itemUid: U.forge,
			x: 1,
			y: 0,
		},
		{
			itemUid: U.forge,
			x: 2,
			y: 0,
		},
	];
	if (full)
		for (let y = 0; y < 2; y++)
			for (let x = 0; x < 5; x++)
				if (!home.board.some((item) => item.x === x && item.y === y))
					home.board.push({
						itemUid: U.tool,
						x,
						y,
					});
	current.items[U.forge].production!.lines.push({
		uid: 9001,
		title: "Replace",
		runtimeMs: 0,
		input: [],
		ui: "default",
		outcome: OutcomePlanSchema.parse({
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					roll: rolls.map((outcome) => ({
						chance: 1,
						outcome: [
							...outcome,
						],
					})),
				},
			],
		}),
	});
	const prepared = prepareGameConfigFn(current);
	const initial = yield* createEngineFixtureFx({
		config: prepared,
	});
	expect(
		initial.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const born = initial.readCheckpointFn();
	const near = born.state.items.find(
		({ itemUid, location }) => itemUid === U.forge && location.position.x === 1,
	);
	const far = born.state.items.find(
		({ itemUid, location }) => itemUid === U.forge && location.position.x === 2,
	);
	const ticket = born.state.items.find(
		({ itemUid, location }) =>
			itemUid === U.tool && location.position.x === 0 && location.position.y === 1,
	);
	if (near === undefined || far === undefined || ticket === undefined)
		throw new Error("Replacement fixture lost its roles.");
	const seed =
		counter === undefined
			? born
			: {
					...born,
					state: {
						...born.state,
						items: born.state.items.map((item) =>
							item.id === near.id
								? {
										...item,
										counters: {
											[O.coins]: counter,
										},
									}
								: item,
						),
					},
				};
	const engine = yield* createEngineFixtureFx({
		config: prepared,
		initial: {
			kind: "restore",
			checkpoint: seed,
		},
	});
	const startFn = (ownerItemId = near.id, productionUid = 9001) =>
		expect(
			engine.commandFn({
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId,
					productionUid,
				},
			}).outcome.kind,
		).toBe("ok");
	const stepFn = () => {
		const reply = engine.commandFn({
			op: "simulation.advance",
			payload: {
				steps: 1,
			},
		});
		expect(reply.outcome.kind).toBe("ok");
		return z
			.array(
				z
					.object({
						type: z.string(),
					})
					.catchall(z.unknown()),
			)
			.parse(reply.events);
	};
	return {
		engine,
		seed,
		near,
		far,
		ticket,
		prepared,
		startFn,
		stepFn,
	};
});
it("hard-replaces even the same definition on a full Board and keeps dead Self fixed across rolls and save/load", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, seed, near, far, prepared, startFn, stepFn } = yield* setupFx(
					structuredClone(config),
					[
						[
							replacement,
						],
						laterSelfOutcomes,
					],
					true,
					{
						min: 0,
						value: 1,
					},
				);
				startFn();
				const events = stepFn(),
					after = engine.readCheckpointFn();
				const successor = after.state.items.find(
					({ itemUid, id }) => itemUid === U.forge && id !== far.id,
				);
				expect(after.state.items).toHaveLength(seed.state.items.length);
				expect(after.state.items.some(({ id }) => id === near.id)).toBe(false);
				expect(successor).toMatchObject({
					location: near.location,
					counters: {
						[O.coins]: {
							min: 0,
							value: 5,
						},
					},
				});
				expect(successor?.revision).not.toBe(near.revision);
				expect(after.state.spaces.some(({ ownerId }) => ownerId === successor?.id)).toBe(
					false,
				);
				expect(
					events.filter(({ type }) => type.startsWith("item:")).map(({ type }) => type),
				).toEqual([
					"item:removed",
					"item:spawned",
				]);
				const restored = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: after,
					},
				});
				expect(restored.readCheckpointFn()).toEqual(after);
			}),
		),
	);
});
it("keeps dead Self Order a no-op while an exact pinned Query and a later capacity block roll replacement back", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				for (const rolls of [
					[
						[
							replacement,
							{
								...order,
								target: {
									type: "query",
									itemUid: U.forge,
									distance: "self",
								},
							},
						],
					],
					[
						[
							replacement,
							selfOrder,
						],
						[
							{
								type: "item",
								subject: "item",
								itemUid: U.tool,
								quantity: {
									min: 20,
									max: 20,
								},
								placement: "drop",
							},
						],
					],
				] satisfies OutcomeSchema.Type[][][]) {
					const { engine, seed, near, startFn, stepFn } = yield* setupFx(
						structuredClone(config),
						rolls,
					);
					startFn();
					expect(stepFn()).toEqual([]);
					const after = engine.readCheckpointFn();
					expect(after.state.items).toEqual(seed.state.items);
					expect(after.state.spaces).toEqual(seed.state.spaces);
					expect(after.state.jobs).toMatchObject([
						{
							ownerItemId: near.id,
							remainingMs: 0,
						},
					]);
				}
			}),
		),
	);
});
it("replaces on a full Board while preserving an independent peer beside the fresh same-cell successor", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, near, far, ticket, startFn, stepFn } = yield* setupFx(
					structuredClone(config),
					[
						[
							replacement,
						],
					],
					true,
				);
				startFn();
				stepFn();
				const after = engine.readCheckpointFn();
				expect(after.state.items.some(({ id }) => id === near.id)).toBe(false);
				expect(after.state.items.find(({ id }) => id === ticket.id)).toEqual(ticket);
				expect(
					after.state.items.find(
						({ itemUid, id }) => itemUid === U.forge && id !== far.id,
					)?.location,
				).toEqual(near.location);
			}),
		),
	);
});
it("transfers only explicit Counter receipts from live pre-Replace Self and preserves them through restore", async () => {
	const current = structuredClone(config);
	current.counters.push({
		uid: 207,
		title: "New",
	});
	current.items[U.tool].counters = [
		{
			uid: O.coins,
			initial: 100,
			min: 0,
			max: 100,
		},
		{
			uid: 207,
			initial: 9,
			min: 0,
			max: 10,
		},
	];
	const transfer = {
		type: "counter-transfer",
		counterUid: O.coins,
	} as const;
	const sequence: OutcomeSchema.Type[] = [
		{
			type: "counter",
			counterUid: O.coins,
			delta: -5,
		},
		{
			...replacement,
			itemUid: U.tool,
		},
		transfer,
		{
			type: "counter-transfer",
			counterUid: 207,
		},
		{
			type: "counter",
			counterUid: O.coins,
			delta: 50,
		},
	];
	current.items[U.forge].production!.lines.push({
		uid: 9002,
		title: "Accepted transfer",
		runtimeMs: 0,
		input: [],
		ui: "default",
		outcome: {
			type: "sequence",
			outcome: sequence,
		},
	});
	current.items[U.tool].production = {
		lines: [
			{
				uid: 9003,
				title: "Isolated transfer",
				runtimeMs: 0,
				input: [],
				ui: "default",
				outcome: {
					type: "sequence",
					outcome: [
						transfer,
					],
				},
			},
		],
	};
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, seed, near, prepared, startFn, stepFn } = yield* setupFx(
					current,
					[
						[
							...sequence,
							{
								type: "item",
								subject: "item",
								itemUid: U.tool,
								quantity: {
									min: 20,
									max: 20,
								},
								placement: "drop",
							},
						],
					],
					false,
					{
						min: 0,
						max: 80,
						value: 10,
					},
				);
				startFn();
				expect(stepFn()).toEqual([]);
				const blocked = engine.readCheckpointFn();
				expect(blocked.state.items).toEqual(seed.state.items);
				const job = blocked.state.jobs[0];
				if (job === undefined) throw new Error("Blocked transfer lost its ready Job.");
				expect(
					engine.commandFn({
						op: "production.cancelJob",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: near.id,
							jobId: job.id,
						},
					}).outcome.kind,
				).toBe("ok");
				startFn(near.id, 9002);
				stepFn();
				const accepted = engine.readCheckpointFn();
				const successor = accepted.state.items.find(
					({ itemUid, id }) =>
						itemUid === U.tool && !seed.state.items.some((item) => item.id === id),
				);
				if (successor === undefined) throw new Error("Transfer lost its successor.");
				expect(successor.counters).toEqual({
					[O.coins]: {
						value: 5,
						min: 0,
						max: 80,
					},
					207: {
						value: 9,
						min: 0,
						max: 10,
					},
				});
				startFn(successor.id, 9003);
				stepFn();
				const isolated = engine.readCheckpointFn();
				expect(isolated.state.items).toEqual(accepted.state.items);
				const restored = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: isolated,
					},
				});
				expect(restored.readCheckpointFn()).toEqual(isolated);
			}),
		),
	);
});
