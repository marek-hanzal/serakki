import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { JobsTestUids as U, config } from "./advanceRuntimeStepFx.jobs.test/fixtures";

it.each([
	{
		count: 3,
		durationMs: 3_600_000,
		title: "advances an immutable multi-job step and retains the full6000-step budget in one commit",
	},
	{
		count: 12,
		durationMs: 100,
		title: "completes tied jobs by stable ID without implicitly starting any future work",
	},
])("$title", async ({ count, durationMs }) => {
	const authored = structuredClone(config);
	const home = authored.spaces.find(({ uid }) => uid === U.home);
	const line = authored.items[U.workshop]?.production?.lines[0];
	if (home === undefined || line === undefined)
		throw new Error("Job cohort fixture lost its recipe.");
	home.board = Array.from(
		{
			length: count,
		},
		(_, index) => ({
			itemUid: U.workshop,
			x: index % 15,
			y: Math.floor(index / 15),
		}),
	);
	line.runtimeMs = durationMs;
	const prepared = prepareGameConfigFn(authored);
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const initial = yield* createEngineFixtureFx({
					config: prepared,
				});
				expect(
					initial.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				for (const owner of initial.readCheckpointFn().state.items)
					expect(
						initial.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: owner.id,
								productionUid: U.build,
							},
						}).outcome.kind,
					).toBe("ok");
				const paid = initial.readCheckpointFn();
				const reversed = {
					...paid,
					state: {
						...paid.state,
						jobs: [
							...paid.state.jobs,
						].reverse(),
						items: [
							...paid.state.items,
						].reverse(),
					},
				};
				const engine = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: reversed,
					},
				});
				const reply = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				const advanced = engine.readCheckpointFn();
				expect(paid.state.jobs.every(({ remainingMs }) => remainingMs === durationMs)).toBe(
					true,
				);
				if (durationMs === 100) {
					expect(advanced.state.jobs).toEqual([]);
					expect(reply.events).toEqual(
						[
							...paid.state.jobs,
						]
							.sort((a, b) => a.id - b.id)
							.map((job) => ({
								type: "job:completed",
								jobId: job.id,
								ownerItemId: job.ownerItemId,
								itemUid: U.workshop,
								productionUid: U.build,
								space: paid.state.currentSpace,
							})),
					);
					expect(
						engine.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 10,
							},
						}).events,
					).toEqual([]);
					expect(engine.readCheckpointFn().state.jobs).toEqual([]);
				} else {
					expect(advanced.state.jobs).toHaveLength(3);
					expect(
						advanced.state.jobs.every(
							({ remainingMs }) => remainingMs === durationMs - 100,
						),
					).toBe(true);
					expect(advanced.state.items).toEqual(reversed.state.items);
					const manual = engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 6000,
						},
					});
					expect(manual.outcome.kind).toBe("ok");
					expect(manual.sequence).toBe(advanced.sequence + 1);
					expect(manual.events).toEqual([]);
					expect(
						engine
							.readCheckpointFn()
							.state.jobs.every(
								({ remainingMs }) => remainingMs === durationMs - 600_100,
							),
					).toBe(true);
					expect(engine.readCheckpointFn().state.time).toBe(advanced.state.time + 225);
				}
			}),
		),
	);
});
