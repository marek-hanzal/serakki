// long-file: 375 lines; one Replace owner: hard replacement, rollback and Counter transfer share the Replace Line setup; the formatter expands the authored literals.
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { eventsFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import type { z } from "zod";
import type { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { order, OrderTestUids as U } from "./OrderOutcome.test/fixture";
import {
	config,
	laterSelfOutcomes,
	ReplaceTestUids as R,
	replacement,
	selfOrder,
} from "./ReplaceOutcome.test/fixture";

/** Adds the near forge's Replace Line rolling `rolls`; `full` fills every free home cell with tools. */
const setupFx = Effect.fn(function* (
	current: typeof config,
	rolls: readonly (readonly z.infer<typeof OutcomeSchema>[])[],
	full = false,
	counter?: z.infer<typeof CounterStateSchema>,
) {
	const home = current.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Replacement fixture lost its home.");
	if (full)
		for (let y = 0; y < 2; y++)
			for (let x = 0; x < 5; x++)
				if (!home.board.some((item) => item.x === x && item.y === y))
					home.board.push({
						itemUid: U.tool,
						x,
						y,
					});
	current.items[U.forge].production?.lines.push({
		uid: R.replace,
		title: "Replace",
		runtimeMs: 0,
		input: [],
		ui: "default",
		outcome: OutcomePlanSchema.parse({
			type: "roll",
			roll: rolls.map((outcome) => ({
				chance: 100,
				outcome,
			})),
		}),
	});
	const prepared = prepareGameConfigFn(current);
	const born = (yield* createStartedEngineFixtureFx({
		config: prepared,
	})).readCheckpointFn();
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
											[U.coins]: counter,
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
	return {
		engine,
		seed,
		near,
		far,
		ticket,
		prepared,
		startFn: (ownerItemId: number = near.id, productionUid: number = R.replace) =>
			engine.resultFn(engine.startLineFn(ownerItemId, productionUid)),
		stepFn: () => {
			const reply = engine.advanceFn();
			engine.resultFn(reply);
			return eventsFn(reply.events);
		},
	};
});

it.effect(
	"hard-replaces even the same definition on a full Board and keeps dead Self fixed across rolls and save/load",
	() =>
		Effect.gen(function* () {
			const { engine, seed, near, far, ticket, prepared, startFn, stepFn } = yield* setupFx(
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
			// An independent peer beside the fresh same-cell successor is untouched.
			expect(after.state.items.find(({ id }) => id === ticket.id)).toEqual(ticket);
			expect(successor).toMatchObject({
				location: near.location,
				counters: {
					[U.coins]: {
						min: 0,
						value: 5,
					},
				},
			});
			expect(successor?.revision).not.toBe(near.revision);
			expect(after.state.spaces.some(({ ownerId }) => ownerId === successor?.id)).toBe(false);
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
);
it.effect(
	"keeps dead Self Order a no-op while an exact pinned Query and a later capacity block roll replacement back",
	() =>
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
			] satisfies z.infer<typeof OutcomeSchema>[][][]) {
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
);
it.effect(
	"transfers only explicit Counter receipts from live pre-Replace Self and preserves them through restore",
	() =>
		Effect.gen(function* () {
			const current = structuredClone(config);
			current.counters.push({
				uid: R.fresh,
				title: "New",
			});
			current.items[U.tool].counters = [
				{
					uid: U.coins,
					initial: 100,
					min: 0,
					max: 100,
				},
				{
					uid: R.fresh,
					initial: 9,
					min: 0,
					max: 10,
				},
			];
			const transfer = {
				type: "counter-transfer",
				counterUid: U.coins,
			} as const;
			const sequence: z.infer<typeof OutcomeSchema>[] = [
				{
					type: "counter",
					counterUid: U.coins,
					delta: -5,
				},
				{
					...replacement,
					itemUid: U.tool,
				},
				transfer,
				{
					type: "counter-transfer",
					counterUid: R.fresh,
				},
				{
					type: "counter",
					counterUid: U.coins,
					delta: 50,
				},
			];
			current.items[U.forge].production?.lines.push({
				uid: R.accepted,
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
						uid: R.isolated,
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
			engine.resultFn(
				engine.commandFn({
					op: "production.cancelJob",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: near.id,
						jobId: job.id,
					},
				}),
			);
			startFn(near.id, R.accepted);
			stepFn();
			const accepted = engine.readCheckpointFn();
			const successor = accepted.state.items.find(
				({ itemUid, id }) =>
					itemUid === U.tool && !seed.state.items.some((item) => item.id === id),
			);
			if (successor === undefined) throw new Error("Transfer lost its successor.");
			expect(successor.counters).toEqual({
				[U.coins]: {
					value: 5,
					min: 0,
					max: 80,
				},
				[R.fresh]: {
					value: 9,
					min: 0,
					max: 10,
				},
			});
			startFn(successor.id, R.isolated);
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
);
