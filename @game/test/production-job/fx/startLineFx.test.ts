import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

const configFn = (stock: number) => {
	const config = createJobTestConfig();
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Paid work fixture lost its home.");
	home.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
		...Array.from(
			{
				length: stock,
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
	const production = config.items[U.forge]?.production;
	if (production === undefined) throw new Error("Paid work fixture lost its recipes.");
	production.lines.push({
		...production.lines[0],
		uid: U.slowLine,
		runtimeMs: 3000,
	});
	return prepareGameConfigFn(config);
};

describe("paid Production admission", () => {
	it.effect("atomically pays a complete recipe and publishes one already-running Job", () =>
		Effect.gen(function* () {
			const config = configFn(6);
			const engine = yield* createStartedEngineFixtureFx({
				config,
			});
			const before = engine.readCheckpointFn();
			const owner = before.state.items.find(({ itemUid }) => itemUid === U.forge);
			if (owner === undefined) throw new Error("Paid work fixture lost its owner.");
			const reply = engine.startLineFn(owner.id, U.line);
			expect(reply.outcome.kind).toBe("ok");
			const paid = engine.readCheckpointFn();
			expect(paid.state.jobs).toHaveLength(1);
			const job = paid.state.jobs[0];
			if (job === undefined) throw new Error("Accepted Production lost its Job.");
			expect(job).toMatchObject({
				ownerItemId: owner.id,
				productionUid: U.line,
				durationMs: 1000,
				remainingMs: 1000,
			});
			expect(paid.state.items.filter(({ itemUid }) => itemUid === U.water)).toHaveLength(3);
			expect(reply.events).toContainEqual(
				expect.objectContaining({
					type: "job:started",
					jobId: job.id,
					ownerItemId: owner.id,
					productionUid: U.line,
				}),
			);
			expect(
				reply.events.filter(
					(event) =>
						typeof event === "object" &&
						event !== null &&
						"type" in event &&
						event.type === "item:consumed",
				),
			).toHaveLength(3);
			const restored = yield* createEngineFixtureFx({
				config,
				initial: {
					kind: "restore",
					checkpoint: paid,
				},
			});
			expect(restored.readCheckpointFn()).toEqual(paid);
			restored.resultFn(restored.advanceFn(10));
			const completed = restored.readCheckpointFn();
			expect(completed.state.jobs).toEqual([]);
			expect(completed.state.items).toEqual(paid.state.items);
			expect(before.state.items.filter(({ itemUid }) => itemUid === U.water)).toHaveLength(6);
			expect(paid.state.jobs[0]?.remainingMs).toBe(1000);
			restored.resultFn(restored.startLineFn(owner.id, U.slowLine));
			const slow = restored.readCheckpointFn();
			expect(slow.state.jobs[0]).toMatchObject({
				productionUid: U.slowLine,
				durationMs: 3000,
				remainingMs: 3000,
			});
			expect(slow.state.items.some(({ itemUid }) => itemUid === U.water)).toBe(false);
			restored.resultFn(restored.advanceFn(30));
			expect(restored.readCheckpointFn().state.jobs).toEqual([]);
		}),
	);

	it.effect(
		"rejects incomplete material without retaining intent or starting when later stock arrives",
		() =>
			Effect.gen(function* () {
				const engine = yield* createStartedEngineFixtureFx({
					config: configFn(0),
				});
				const before = engine.readCheckpointFn();
				const owner = before.state.items.find(({ itemUid }) => itemUid === U.forge);
				if (owner === undefined) throw new Error("Paid work fixture lost its owner.");
				const startFn = () => engine.startLineFn(owner.id, U.line);
				expect(startFn().outcome).toMatchObject({
					kind: "error",
					error: expect.arrayContaining([
						EngineErrorCode.LineRunUnavailableError,
					]),
				});
				expect(engine.readCheckpointFn()).toEqual(before);
				for (let x = 1; x <= 3; x++) engine.spawnFn(U.water, x, 0, owner.location.space);
				engine.resultFn(engine.advanceFn());
				expect(engine.readCheckpointFn().state.jobs).toEqual([]);
				expect(startFn().outcome.kind).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs[0]?.remainingMs).toBe(1000);
				expect(
					engine
						.readCheckpointFn()
						.state.items.some(({ itemUid }) => itemUid === U.water),
				).toBe(false);
			}),
	);

	it.effect("rejects a second start on a busy owner without spending more inputs", () =>
		Effect.gen(function* () {
			const engine = yield* createStartedEngineFixtureFx({
				config: configFn(6),
			});
			const owner = engine
				.readCheckpointFn()
				.state.items.find(({ itemUid }) => itemUid === U.forge);
			if (owner === undefined) throw new Error("Paid work fixture lost its owner.");
			const startFn = () => engine.startLineFn(owner.id, U.line);
			expect(startFn().outcome.kind).toBe("ok");
			const before = engine.readCheckpointFn();
			expect(startFn().outcome).toMatchObject({
				kind: "error",
				error: [
					EngineErrorCode.JobOwnerBusyError,
					[
						Skb3.FailureField.ownerItemId,
						owner.id,
					],
					[
						Skb3.FailureField.jobIds,
						[
							before.state.jobs[0]?.id,
						],
					],
				],
			});
			expect(engine.readCheckpointFn()).toEqual(before);
		}),
	);
});
