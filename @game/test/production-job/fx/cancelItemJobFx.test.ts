import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

const energy = 701;
const configFn = () => {
	const config = createJobTestConfig();
	const home = config.spaces.find(({ uid }) => uid === U.home);
	const owner = config.items[U.forge];
	if (home === undefined || owner?.production === undefined)
		throw new Error("Cancel fixture lost its owned recipe.");
	home.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
		...Array.from(
			{
				length: 6,
			},
			(_, index) => ({
				itemUid: U.water,
				x: 1 + (index % 3),
				y: Math.floor(index / 3),
			}),
		),
		{
			itemUid: U.tool,
			x: 4,
			y: 1,
		},
	];
	config.counters = [
		{
			uid: energy,
			title: "Energy",
		},
	];
	owner.counters = [
		{
			uid: energy,
			initial: 2,
			min: 0,
			max: 2,
		},
	];
	for (const line of owner.production.lines)
		line.outcome = {
			type: "sequence",
			outcome: [
				{
					type: "counter",
					counterUid: energy,
					delta: -1,
				},
			],
		};
	return prepareGameConfigFn(config);
};

it("cancels exact paid work without refunding consumed material or applying completion effects", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: configFn(),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const owner = engine
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.forge);
				if (owner === undefined) throw new Error("Cancel fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.line,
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
				const before = engine.readCheckpointFn();
				const job = before.state.jobs[0];
				if (job === undefined) throw new Error("Cancel fixture lost its paid Job.");
				expect(job.remainingMs).toBe(900);
				expect(
					before.state.items.find(({ id }) => id === owner.id)?.counters?.[energy]?.value,
				).toBe(2);
				expect(
					before.state.items.filter(({ itemUid }) => itemUid === U.water),
				).toHaveLength(3);
				const reply = engine.commandFn({
					op: "production.cancelJob",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: owner.id,
						jobId: job.id,
					},
				});
				expect(reply.outcome).toMatchObject({
					kind: "ok",
					result: true,
				});
				const after = engine.readCheckpointFn();
				expect(after.state.items).toEqual(before.state.items);
				expect(after.state.jobs).toEqual([]);
				expect(reply.events).toContainEqual(
					expect.objectContaining({
						type: "job:aborted",
						jobId: job.id,
						ownerItemId: owner.id,
						reason: "player-cancelled",
					}),
				);
				expect(reply.events).toHaveLength(1);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 20,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.items).toEqual(after.state.items);
			}),
		),
	);
});

it("ignores stale or foreign job identities instead of cancelling another active job", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: configFn(),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const owner = engine
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.forge);
				if (owner === undefined) throw new Error("Cancel fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.line,
						},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				const job = before.state.jobs[0];
				if (job === undefined) throw new Error("Cancel fixture lost its paid Job.");
				for (const payload of [
					{
						ownerItemId: owner.id,
						jobId: 9001,
					},
					{
						ownerItemId: 9002,
						jobId: job.id,
					},
				]) {
					const reply = engine.commandFn({
						op: "production.cancelJob",
						payload: {
							origin: {
								kind: "tool",
							},
							...payload,
						},
					});
					expect(reply.outcome).toMatchObject({
						kind: "ok",
						result: false,
					});
					expect(reply.events).toEqual([]);
					expect(engine.readCheckpointFn()).toEqual(before);
				}
			}),
		),
	);
});
