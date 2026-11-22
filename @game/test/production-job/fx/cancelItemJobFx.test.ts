import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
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

it.effect(
	"cancels exact paid work without refunding consumed material or applying completion effects",
	() =>
		Effect.gen(function* () {
			const engine = yield* createStartedEngineFixtureFx({
				config: configFn(),
			});
			const owner = engine
				.readCheckpointFn()
				.state.items.find(({ itemUid }) => itemUid === U.forge);
			if (owner === undefined) throw new Error("Cancel fixture lost its owner.");
			engine.resultFn(engine.startLineFn(owner.id, U.line));
			engine.resultFn(engine.advanceFn());
			const before = engine.readCheckpointFn();
			const job = before.state.jobs[0];
			if (job === undefined) throw new Error("Cancel fixture lost its paid Job.");
			expect(job.remainingMs).toBe(900);
			expect(
				before.state.items.find(({ id }) => id === owner.id)?.counters?.[energy]?.value,
			).toBe(2);
			expect(before.state.items.filter(({ itemUid }) => itemUid === U.water)).toHaveLength(3);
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
					productionUid: U.line,
					reason: "player-cancelled",
				}),
			);
			expect(reply.events).toHaveLength(1);
			engine.resultFn(engine.advanceFn(20));
			expect(engine.readCheckpointFn().state.items).toEqual(after.state.items);
		}),
);

it.effect("ignores stale or foreign job identities instead of cancelling another active job", () =>
	Effect.gen(function* () {
		const engine = yield* createStartedEngineFixtureFx({
			config: configFn(),
		});
		const owner = engine
			.readCheckpointFn()
			.state.items.find(({ itemUid }) => itemUid === U.forge);
		if (owner === undefined) throw new Error("Cancel fixture lost its owner.");
		engine.resultFn(engine.startLineFn(owner.id, U.line));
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
);
