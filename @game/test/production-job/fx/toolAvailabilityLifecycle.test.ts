// long-file: 293 lines; one hydration scenario walks a single shared tool witness across paid Jobs, and its config is that scenario's only fixture.
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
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
	observe: 703,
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
		[JobTestUids.tool]: {
			...base.items[JobTestUids.tool],
			interval: [
				{
					uid: Uids.observe,
					intervalMs: 100,
					type: "sequence",
					outcome: [],
				},
			],
		},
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
it.effect(
	"shares a live Condition tool across paid Jobs and resumes after hydration with the same or a replacement witness",
	() =>
		Effect.gen(function* () {
			const authored = structuredClone(config);
			const home = authored.spaces.find(({ uid }) => uid === JobTestUids.home);
			if (home === undefined) throw new Error("Tool fixture lost its home.");
			home.board = [
				[
					JobTestUids.forge,
					0,
					0,
				],
				[
					JobTestUids.forge,
					2,
					0,
				],
				[
					JobTestUids.water,
					0,
					1,
				],
				[
					JobTestUids.water,
					2,
					1,
				],
				[
					JobTestUids.tool,
					4,
					1,
				],
			].map(([itemUid = 0, x = 0, y = 0]) => ({
				itemUid,
				x,
				y,
			}));
			const prepared = prepareGameConfigFn(authored);
			const engine = yield* createStartedEngineFixtureFx({
				config: prepared,
			});
			const initial = engine.readCheckpointFn();
			const owners = initial.state.items.filter(
				({ itemUid }) => itemUid === JobTestUids.forge,
			);
			const tool = initial.state.items.find(({ itemUid }) => itemUid === JobTestUids.tool);
			const [a, b] = owners;
			if (a === undefined || b === undefined || tool === undefined)
				throw new Error("Tool fixture lost its owners.");
			const statusFn = (fixture: typeof engine, ownerItemId: number) =>
				fixture.binding.decodeFn(
					fixture.engine.query(
						fixture.binding.encodeFn({
							op: Skb3.Query["studio.productionStatus"],
							payload: {
								ownerItemId,
							},
						}),
					),
				);
			const relocateFn = (fixture: typeof engine, x: number, y: number) =>
				fixture.resultFn(
					fixture.commandFn({
						op: "studio.relocateItem",
						payload: {
							itemId: tool.id,
							location: {
								space: tool.location.space,
								position: {
									x,
									y,
								},
							},
						},
					}),
				);
			// An Interval-only owner exposes no Production work.
			expect(statusFn(engine, tool.id)).toMatchObject({
				value: {
					jobs: [],
					lines: [],
				},
			});
			expect(engine.startLineFn(a.id, Uids.work).outcome).toMatchObject({
				kind: "error",
				error: expect.arrayContaining([
					EngineErrorCode.LineRunUnavailableError,
				]),
			});
			expect(engine.readCheckpointFn()).toEqual(initial);
			relocateFn(engine, 1, 0);
			engine.resultFn(engine.startLineFn(a.id, Uids.work));
			engine.resultFn(engine.startLineFn(b.id, Uids.timed));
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
			restored.resultFn(restored.advanceFn(4));
			expect(restored.readCheckpointFn().state.jobs).toEqual(paid.state.jobs);
			expect(statusFn(restored, a.id)).toMatchObject({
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
			relocateFn(restored, 1, 0);
			restored.resultFn(restored.advanceFn());
			expect(
				restored.readCheckpointFn().state.jobs.map(({ remainingMs }) => remainingMs),
			).toEqual([
				1900,
			]);
			relocateFn(restored, 4, 1);
			restored.resultFn(restored.advanceFn());
			expect(restored.readCheckpointFn().state.jobs[0]?.remainingMs).toBe(1900);
			restored.spawnFn(JobTestUids.tool, 1, 0, tool.location.space);
			restored.resultFn(restored.advanceFn());
			expect(restored.readCheckpointFn().state.jobs[0]).toMatchObject({
				id: paid.state.jobs[1]?.id,
				remainingMs: 1800,
			});
			restored.resultFn(restored.advanceFn(18));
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
			restored.spawnFn(JobTestUids.water, 0, 1, tool.location.space);
			const beforeRetry = restored.readCheckpointFn();
			expect(restored.startLineFn(a.id, Uids.work).outcome).toMatchObject({
				kind: "error",
				error: expect.arrayContaining([
					EngineErrorCode.LineRunUnavailableError,
				]),
			});
			expect(restored.readCheckpointFn()).toEqual(beforeRetry);
		}),
);
