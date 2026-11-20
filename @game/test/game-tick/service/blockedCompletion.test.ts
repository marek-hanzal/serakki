import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	createBlockedCompletionTestConfig,
	BlockedCompletionTestUids as B,
} from "~test/game-tick/support/blockedCompletionTestConfig";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
it("keeps paid work until both placement and availability permit completion", async () => {
	const config = createBlockedCompletionTestConfig();
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Blocked completion fixture lost its Board.");
	home.board = [
		{
			itemUid: B.blockedForge,
			x: 0,
			y: 0,
		},
		{
			itemUid: B.freeForge,
			x: 1,
			y: 0,
		},
		...[
			2,
			3,
			4,
		].map((x) => ({
			itemUid: U.water,
			x,
			y: 0,
		})),
		{
			itemUid: U.tool,
			x: 3,
			y: 1,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const prepared = prepareGameConfigFn(config);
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
				const blockedOwner = born.state.items.find(
					({ itemUid }) => itemUid === B.blockedForge,
				);
				const freeOwner = born.state.items.find(({ itemUid }) => itemUid === B.freeForge);
				const tool = born.state.items.find(({ itemUid }) => itemUid === U.tool);
				if (blockedOwner === undefined || freeOwner === undefined || tool === undefined)
					throw new Error("Blocked completion fixture lost its owners.");
				for (const [ownerItemId, productionUid] of [
					[
						blockedOwner.id,
						B.blockedLine,
					],
					[
						freeOwner.id,
						B.freeLine,
					],
				])
					expect(
						initial.commandFn({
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
				for (let y = 0; y < 2; y++)
					for (let x = 0; x < 5; x++) {
						// biome-ignore lint/plugin/review-long-condition: These three exempt coordinates define the fixture free cells; every remaining cell receives a blocker.
						if ((y === 0 && (x === 0 || x === 1)) || (y === 1 && x === 3)) continue;
						expect(
							initial.commandFn({
								op: "cheat.spawnItem",
								payload: {
									itemUid: B.blocker,
									origin: {
										space: blockedOwner.location.space,
										position: {
											x,
											y,
										},
									},
								},
							}).outcome.kind,
						).toBe("ok");
					}
				expect(
					initial.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 10,
						},
					}).outcome.kind,
				).toBe("ok");
				const blocked = initial.readCheckpointFn();
				expect(blocked.state.jobs).toMatchObject([
					{
						ownerItemId: blockedOwner.id,
						remainingMs: 0,
					},
				]);
				expect(
					blocked.state.jobs.some(({ ownerItemId }) => ownerItemId === freeOwner.id),
				).toBe(false);
				expect(
					blocked.state.items.some(
						({ itemUid }) => itemUid === U.water || itemUid === B.ingot,
					),
				).toBe(false);
				const engine = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: blocked,
					},
				});
				expect(engine.readCheckpointFn()).toEqual(blocked);
				expect(
					engine.commandFn({
						op: "cheat.setWorldTime",
						payload: {
							time: 0,
						},
					}).outcome.kind,
				).toBe("ok");
				for (const item of blocked.state.items
					.filter(({ itemUid }) => itemUid === B.blocker)
					.slice(0, 2))
					expect(
						engine.commandFn({
							op: "cheat.removeItem",
							payload: {
								origin: {
									kind: "tool",
								},
								item: {
									itemId: item.id,
									revision: item.revision,
								},
							},
						}).outcome.kind,
					).toBe("ok");
				const cleared = engine.readCheckpointFn();
				const paused = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(paused.outcome.kind).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toEqual(blocked.state.jobs);
				expect(engine.readCheckpointFn().state.items).toEqual(cleared.state.items);
				expect(paused.events).toEqual([]);
				expect(
					engine.commandFn({
						op: "cheat.setWorldTime",
						payload: {
							time: 720,
						},
					}).outcome.kind,
				).toBe("ok");
				const recovered = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 2,
					},
				});
				expect(recovered.outcome.kind).toBe("ok");
				const final = engine.readCheckpointFn();
				expect(final.state.jobs).toEqual([]);
				expect(final.state.items.some(({ itemUid }) => itemUid === U.water)).toBe(false);
				expect(final.state.items.filter(({ itemUid }) => itemUid === U.tool)).toHaveLength(
					1,
				);
				expect(final.state.items.find(({ id }) => id === tool.id)).toEqual(tool);
				expect(final.state.items.filter(({ itemUid }) => itemUid === B.ingot)).toHaveLength(
					1,
				);
				const facts = z
					.array(
						z
							.object({
								type: z.string(),
							})
							.catchall(z.unknown()),
					)
					.parse(recovered.events);
				expect(facts.filter(({ type }) => type === "job:completed")).toMatchObject([
					{
						jobId: blocked.state.jobs[0]?.id,
					},
				]);
				expect(facts.some(({ type }) => type === "item:consumed")).toBe(false);
			}),
		),
	);
});
