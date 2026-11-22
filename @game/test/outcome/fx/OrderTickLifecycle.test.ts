import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { eventsFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { configFn, productionUid, OrderTestUids as U, setupFx } from "./OrderOutcome.test/fixture";

it.effect("defers a self-ordering zero-duration Job to one completion per Tick cohort", () =>
	Effect.gen(function* () {
		const config = configFn();
		const line = config.items[U.forge].production?.lines.find(
			({ uid }) => uid === productionUid,
		);
		if (line === undefined) throw new Error("Order Tick fixture lost its recipe.");
		config.items[U.water].interval = undefined;
		line.runtimeMs = 0;
		line.outcome = {
			type: "sequence",
			outcome: [
				{
					type: "order",
					target: {
						type: "self",
					},
					productionUid,
				},
			],
		};
		const { engine, initial, near, startFn } = yield* setupFx(config);
		startFn(near.id, productionUid);
		expect(engine.readCheckpointFn().identityCursor).toBe(initial.identityCursor + 1);
		for (let index = 0; index < 2; index++) {
			const reply = engine.advanceFn();
			engine.resultFn(reply);
			const current = engine.readCheckpointFn();
			expect(current.identityCursor).toBe(initial.identityCursor + index + 2);
			expect(current.state.jobs).toEqual([
				{
					id: initial.identityCursor + index + 2,
					ownerItemId: near.id,
					productionUid,
					durationMs: 0,
					remainingMs: 0,
				},
			]);
			expect(
				eventsFn(reply.events).filter(({ type }) => type === "job:completed"),
			).toHaveLength(1);
		}
	}),
);

it.effect.each([
	{
		order: "already sorted",
		gatedFirst: true,
	},
	{
		order: "inverted",
		gatedFirst: false,
	},
])("completes the $order mixed Tick cohort in ascending Job ID order", ({ gatedFirst }) =>
	Effect.gen(function* () {
		const config = configFn();
		config.items[U.water].interval = undefined;
		const [timed, gated] = config.items[U.forge].production?.lines ?? [];
		if (timed === undefined || gated === undefined)
			throw new Error("Mixed Tick fixture needs two recipes.");
		gated.runtimeMs = timed.runtimeMs;
		gated.runWhile = U.coinCost;

		const { engine, near, far, startFn } = yield* setupFx(config);
		startFn(far.id, gatedFirst ? gated.uid : timed.uid);
		startFn(near.id, gatedFirst ? timed.uid : gated.uid);
		const paid = engine.readCheckpointFn().state.jobs;
		const [first, second] = paid;
		if (first === undefined || second === undefined)
			throw new Error("Mixed Tick fixture needs two paid Jobs.");
		expect(paid.map(({ ownerItemId }) => ownerItemId)).toEqual([
			far.id,
			near.id,
		]);
		expect(first.id).toBeLessThan(second.id);
		expect(far.id).toBeGreaterThan(near.id);

		const reply = engine.advanceFn();
		engine.resultFn(reply);
		expect(
			eventsFn(reply.events)
				.filter(({ type }) => type === "job:completed")
				.map(({ jobId }) => jobId),
		).toEqual([
			first.id,
			second.id,
		]);
		expect(engine.readCheckpointFn().state.jobs).toEqual([]);
	}),
);
