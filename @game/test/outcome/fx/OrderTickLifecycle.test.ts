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
