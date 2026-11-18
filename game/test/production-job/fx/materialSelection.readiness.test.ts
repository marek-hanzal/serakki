import { Skb2 } from "~/engine-worker/constant/Skb2";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createConfigFn, MaterialSelectionUids as M } from "./materialSelection.test/fixture";

it("projects paid Production work while Interval-only owners expose no work", async () => {
	const authored = createConfigFn(1);
	const forge = authored.items[U.forge];
	const line = forge?.production?.lines[0];
	const home = authored.spaces.find(({ uid }) => uid === U.home);
	if (forge === undefined || line === undefined || home === undefined)
		throw new Error("Paid status fixture lost its recipe.");
	line.runWhile = 1001;
	authored.items[U.tool] = {
		...authored.items[U.tool],
		uid: U.tool,
		ui: "detail",
		production: undefined,
		interval: [
			{
				uid: M.observe,
				intervalMs: 100,
				type: "sequence",
				outcome: [],
			},
		],
	};
	home.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.water,
			x: 1,
			y: 0,
		},
		{
			itemUid: U.tool,
			x: 2,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(authored),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				const owner = initial.state.items.find(({ itemUid }) => itemUid === U.forge);
				const interval = initial.state.items.find(({ itemUid }) => itemUid === U.tool);
				if (owner === undefined || interval === undefined)
					throw new Error("Paid status fixture lost its owners.");
				const status = (ownerItemId: number) =>
					engine.binding.decodeFn(
						engine.engine.query(
							engine.binding.encodeFn({
								op: Skb2.Query["studio.productionStatus"],
								payload: {
									ownerItemId,
								},
							}),
						),
					);
				expect(status(interval.id)).toMatchObject({
					value: {
						jobs: [],
						lines: [],
					},
				});
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: M.work,
						},
					}).outcome.kind,
				).toBe("ok");
				const paid = engine.readCheckpointFn();
				expect(
					engine.commandFn({
						op: "cheat.setWorldTime",
						payload: {
							time: 0,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(status(owner.id)).toMatchObject({
					value: {
						jobs: [
							{
								status: "paused",
								canContinue: false,
							},
						],
					},
				});
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 6,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toEqual(paid.state.jobs);
				expect(
					engine.commandFn({
						op: "cheat.setWorldTime",
						payload: {
							time: 720,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(status(owner.id)).toMatchObject({
					value: {
						jobs: [
							{
								status: "running",
								canContinue: true,
							},
						],
					},
				});
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs[0]?.remainingMs).toBe(1900);
				expect(
					engine
						.readCheckpointFn()
						.state.items.some(({ itemUid }) => itemUid === U.water),
				).toBe(false);
				expect(status(owner.id)).toMatchObject({
					value: {
						jobs: [
							{
								jobId: paid.state.jobs[0]?.id,
								remainingMs: 1900,
								status: "running",
								canContinue: true,
							},
						],
					},
				});
			}),
		),
	);
});
