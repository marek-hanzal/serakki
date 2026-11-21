import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";

const Uids = {
	energy: 701,
	startEnergy: 1101,
	toolCondition: 1102,
	work: 201,
	timed: 202,
} as const;

const base = createJobTestConfig();
const config = GameConfigSchema.parse({
	...base,
	counters: [
		{
			uid: Uids.energy,
			title: "Energy",
		},
	],
	items: {
		...base.items,
		[JobTestUids.forge]: {
			...base.items[JobTestUids.forge],
			counters: [
				{
					uid: Uids.energy,
					min: 0,
					max: 2,
					initial: 2,
				},
			],
			conditions: [
				{
					uid: Uids.startEnergy,
					title: "Enough energy to begin",
					root: {
						type: "counter",
						counterUid: Uids.energy,
						min: 2,
					},
				},
				{
					uid: Uids.toolCondition,
					title: "Nearby tool",
					root: {
						type: "range",
						min: 1,
						query: {
							distance: "close",
							selector: {
								type: "item",
								itemUid: JobTestUids.tool,
							},
						},
					},
				},
			],
			production: {
				lines: [
					{
						uid: Uids.work,
						title: "Work",
						available: Uids.startEnergy,
						runWhile: Uids.toolCondition,
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 0,
						input: [
							{
								type: "materials",
								quantity: 1,
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: JobTestUids.water,
									},
								},
							},
						],
					},
				],
			},
		},
	},
});
const zeroLine = config.items[JobTestUids.forge].production!.lines[0];
config.items[JobTestUids.forge].production!.lines.push({
	...zeroLine,
	uid: Uids.timed,
	runtimeMs: 2000,
});
it("shares a live Condition tool across paid Jobs and resumes after hydration with the same or a replacement witness", async () => {
	const authored = structuredClone(config);
	const home = authored.spaces.find(({ uid }) => uid === JobTestUids.home);
	if (home === undefined) throw new Error("Tool fixture lost its home.");
	home.board = [
		{
			itemUid: JobTestUids.forge,
			x: 0,
			y: 0,
		},
		{
			itemUid: JobTestUids.forge,
			x: 2,
			y: 0,
		},
		{
			itemUid: JobTestUids.water,
			x: 0,
			y: 1,
		},
		{
			itemUid: JobTestUids.water,
			x: 2,
			y: 1,
		},
		{
			itemUid: JobTestUids.tool,
			x: 4,
			y: 1,
		},
	];
	const prepared = prepareGameConfigFn(authored);
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepared,
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				const owners = initial.state.items.filter(
					({ itemUid }) => itemUid === JobTestUids.forge,
				);
				const tool = initial.state.items.find(
					({ itemUid }) => itemUid === JobTestUids.tool,
				);
				const [a, b] = owners;
				if (a === undefined || b === undefined || tool === undefined)
					throw new Error("Tool fixture lost its owners.");
				const start = (ownerItemId: number, productionUid: number) => ({
					op: "production.start" as const,
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId,
						productionUid,
					},
				});
				expect(engine.commandFn(start(a.id, Uids.work)).outcome).toMatchObject({
					kind: "error",
					error: expect.arrayContaining([
						EngineErrorCode.LineRunUnavailableError,
					]),
				});
				expect(engine.readCheckpointFn()).toEqual(initial);
				expect(
					engine.commandFn({
						op: "studio.relocateItem",
						payload: {
							itemId: tool.id,
							location: {
								space: tool.location.space,
								position: {
									x: 1,
									y: 0,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.commandFn(start(a.id, Uids.work)).outcome.kind).toBe("ok");
				expect(engine.commandFn(start(b.id, Uids.timed)).outcome.kind).toBe("ok");
				const paid = engine.readCheckpointFn();
				expect(paid.state.jobs.map(({ durationMs }) => durationMs)).toEqual([
					0,
					2000,
				]);
				expect(paid.state.items.some(({ itemUid }) => itemUid === JobTestUids.water)).toBe(
					false,
				);
				// A public restored paid checkpoint may already be below a start-only Counter gate.
				for (const item of paid.state.items) {
					const energy = item.counters?.[Uids.energy];
					if (energy !== undefined) energy.value = 1;
					if (item.id === tool.id)
						item.location.position = {
							x: 4,
							y: 1,
						};
				}
				const restored = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: paid,
					},
				});
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 4,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(restored.readCheckpointFn().state.jobs).toEqual(paid.state.jobs);
				expect(
					restored.binding.decodeFn(
						restored.engine.query(
							restored.binding.encodeFn({
								op: Skb3.Query["studio.productionStatus"],
								payload: {
									ownerItemId: a.id,
								},
							}),
						),
					),
				).toMatchObject({
					value: {
						jobs: [
							{
								remainingMs: 0,
								status: "paused",
								canContinue: false,
							},
						],
					},
				});

				expect(
					restored.commandFn({
						op: "studio.relocateItem",
						payload: {
							itemId: tool.id,
							location: {
								space: tool.location.space,
								position: {
									x: 1,
									y: 0,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					restored.readCheckpointFn().state.jobs.map(({ remainingMs }) => remainingMs),
				).toEqual([
					1900,
				]);
				expect(
					restored.commandFn({
						op: "studio.relocateItem",
						payload: {
							itemId: tool.id,
							location: {
								space: tool.location.space,
								position: {
									x: 4,
									y: 1,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(restored.readCheckpointFn().state.jobs[0]?.remainingMs).toBe(1900);
				expect(
					restored.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: JobTestUids.tool,
							origin: {
								space: tool.location.space,
								position: {
									x: 1,
									y: 0,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(restored.readCheckpointFn().state.jobs[0]).toMatchObject({
					id: paid.state.jobs[1]?.id,
					remainingMs: 1800,
				});
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 18,
						},
					}).outcome.kind,
				).toBe("ok");
				const completed = restored.readCheckpointFn();
				expect(completed.state.jobs).toEqual([]);
				expect(
					completed.state.items.filter(({ itemUid }) => itemUid === JobTestUids.tool),
				).toHaveLength(2);
				expect(
					owners.map(
						({ id }) =>
							completed.state.items.find((item) => item.id === id)?.counters?.[
								Uids.energy
							]?.value,
					),
				).toEqual([
					1,
					1,
				]);
				expect(
					restored.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: JobTestUids.water,
							origin: {
								space: tool.location.space,
								position: {
									x: 0,
									y: 1,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				const beforeRetry = restored.readCheckpointFn();
				expect(restored.commandFn(start(a.id, Uids.work)).outcome).toMatchObject({
					kind: "error",
					error: expect.arrayContaining([
						EngineErrorCode.LineRunUnavailableError,
					]),
				});
				expect(restored.readCheckpointFn()).toEqual(beforeRetry);
			}),
		),
	);
});
