import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ClockTestUids as U } from "./clockSchedule.test/fixture";
import { createPulseConfigFn } from "./advanceItemSchedulesFx.test/fixture";

it.each([
	{
		sourceFirst: true,
		emitted: 0,
	},
	{
		sourceFirst: false,
		emitted: 1,
	},
])(
	"a pulse observes earlier aging, not the final batch (source first: $sourceFirst)",
	async ({ sourceFirst, emitted }) => {
		const config = createPulseConfigFn({
			interval: [
				{
					uid: U.permitPhase,
					intervalMs: 100,
					type: "sequence",
					outcome: [
						{
							type: "remove",
						},
					],
				},
			],
		});
		config.start.initialSpaceUids = [
			...config.start.initialSpaceUids,
			U.home,
		];
		const home = config.spaces.find(({ uid }) => uid === U.home);
		if (home === undefined) throw new Error("Pulse fixture has no home.");
		const clock = {
			itemUid: U.clock,
			x: 0,
			y: 0,
		};
		const permit = {
			itemUid: U.permit,
			x: 1,
			y: 0,
		};
		const tail = {
			itemUid: U.result,
			x: 2,
			y: 0,
		};
		home.board = sourceFirst
			? [
					permit,
					tail,
					clock,
				]
			: [
					clock,
					permit,
					tail,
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
					const saved = initial.readCheckpointFn();
					const source = saved.state.items.find(({ itemUid }) => itemUid === U.permit);
					const existing = saved.state.items.find(({ itemUid }) => itemUid === U.result);
					const owner = saved.state.items.find(({ itemUid }) => itemUid === U.clock);
					if (source === undefined || existing === undefined || owner === undefined)
						throw new Error("Pulse participants are absent.");
					const checkpoint = {
						...saved,
						state: {
							...saved.state,
							items: [
								source,
								existing,
								owner,
							],
						},
					};
					const restored = yield* createEngineFixtureFx({
						config: prepared,
						initial: {
							kind: "restore",
							checkpoint,
						},
					});
					const reply = restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					});
					expect(reply.outcome.kind).toBe("ok");
					const final = restored.readCheckpointFn();
					expect(final.state.jobs).toEqual([]);
					expect(final.state.items.some(({ id }) => id === source.id)).toBe(false);
					expect(
						final.state.items.filter(({ itemUid }) => itemUid === U.result),
					).toHaveLength(1 + emitted);
					expect(
						final.state.items.find(({ id }) => id === existing.id)?.schedule?.[
							U.resultPhase
						].remainingMs,
					).toBe(900);
					for (const item of final.state.items)
						if (item.itemUid === U.result && item.id !== existing.id)
							expect(item.schedule?.[U.resultPhase].remainingMs).toBe(1000);
					expect(
						final.state.items.find(({ id }) => id === owner.id)?.schedule?.[U.interval]
							.remainingMs,
					).toBe(100);
					expect(
						saved.state.items.find(({ id }) => id === existing.id)?.schedule?.[
							U.resultPhase
						].remainingMs,
					).toBe(1000);
				}),
			),
		);
	},
);
