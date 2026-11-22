import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
	createStartedEngineFixtureFx,
	restoreEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { configFn, OrderTestUids as O } from "~test/outcome/fx/OrderOutcome.test/fixture";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
it.effect(
	"restores a zero-duration Production blocked on Order and retries until a target accepts it",
	() =>
		Effect.gen(function* () {
			const config = configFn();
			for (const line of config.items[U.forge].production!.lines) line.runWhile = undefined;
			const source = config.items[U.water];
			const { uid, intervalMs, available, ...plan } = source.interval![0];
			const outcome = OutcomePlanSchema.parse(plan);
			source.interval = undefined;
			source.production = {
				lines: [
					{
						uid: 206,
						title: "Order",
						input: [],
						outcome,
						runtimeMs: 0,
						ui: "default",
					},
				],
			};
			const home = config.spaces.find(({ uid }) => uid === U.home);
			if (home === undefined) throw new Error("Order completion lost its home.");
			home.board = [
				{
					itemUid: U.water,
					x: 0,
					y: 0,
				},
			];
			const prepared = prepareGameConfigFn(config);
			const initial = yield* createStartedEngineFixtureFx({
				config: prepared,
			});
			const owner = initial.readCheckpointFn().state.items[0];
			if (owner === undefined) throw new Error("Order completion has no source.");
			initial.resultFn(initial.startLineFn(owner.id, 206));
			initial.resultFn(initial.advanceFn());
			const blocked = initial.readCheckpointFn();
			expect(blocked.state.jobs).toMatchObject([
				{
					ownerItemId: owner.id,
					remainingMs: 0,
				},
			]);
			const engine = yield* restoreEngineFixtureFx(prepared, blocked);
			expect(engine.readCheckpointFn()).toEqual(blocked);
			const retried = engine.advanceFn();
			engine.resultFn(retried);
			expect(retried.events).toEqual([]);
			expect(engine.readCheckpointFn().state.jobs).toEqual(blocked.state.jobs);
			engine.spawnFn(U.forge, 1, 0, owner.location.space);
			const target = engine
				.readCheckpointFn()
				.state.items.find(({ itemUid }) => itemUid === U.forge);
			if (target === undefined) throw new Error("Order completion has no target.");
			engine.resultFn(engine.advanceFn());
			expect(engine.readCheckpointFn().state.jobs).toMatchObject([
				{
					ownerItemId: target.id,
					productionUid: O.slow,
					durationMs: 500,
					remainingMs: 500,
				},
			]);
			engine.resultFn(engine.advanceFn());
			const next = engine.readCheckpointFn();
			expect(next.state.jobs).toMatchObject([
				{
					ownerItemId: target.id,
					remainingMs: 400,
				},
			]);
			expect(
				next.state.items.find(({ id }) => id === target.id)?.counters?.[O.coins]?.value,
			).toBe(5);
		}),
);
