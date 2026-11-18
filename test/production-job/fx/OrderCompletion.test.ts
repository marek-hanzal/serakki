import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { configFn, OrderTestUids as O } from "~test/outcome/fx/OrderOutcome.test/fixture";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
it("keeps a zero-duration Production ready when nobody accepts Order, then retries through ordinary paid completion", async () => {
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
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const owner = engine.readCheckpointFn().state.items[0];
				if (owner === undefined) throw new Error("Order completion has no source.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: 206,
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
				const blocked = engine.readCheckpointFn();
				expect(blocked.state.jobs).toMatchObject([
					{
						ownerItemId: owner.id,
						remainingMs: 0,
					},
				]);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toEqual(blocked.state.jobs);
				expect(
					engine.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: U.forge,
							origin: {
								space: owner.location.space,
								position: {
									x: 1,
									y: 0,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				const target = engine
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.forge);
				if (target === undefined) throw new Error("Order completion has no target.");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toMatchObject([
					{
						ownerItemId: target.id,
						productionUid: O.slow,
						durationMs: 500,
						remainingMs: 500,
					},
				]);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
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
		),
	);
});
