import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	createStartedEngineFixtureFx,
	restoreEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { createOutput } from "~test/game-config/support/testConfigSource";
import { ClockTestUids as U, createClockConfig } from "./clockSchedule.test/fixture";

it.effect.each([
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
	({ sourceFirst, emitted }) =>
		Effect.gen(function* () {
			const authored = createClockConfig(
				{
					interval: [
						{
							uid: U.interval,
							intervalMs: 100,
							...createOutput([
								{
									itemUid: U.result,
								},
							]),
							available: U.permitCondition,
						},
					],
				},
				[],
				[],
			);
			const phaseFn = (
				uid: number,
				intervalMs: number,
				outcome: {
					type: "remove";
				}[],
			) => [
				{
					uid,
					intervalMs,
					type: "sequence" as const,
					outcome,
				},
			];
			authored.items[U.permit].interval = phaseFn(U.permitPhase, 100, [
				{
					type: "remove",
				},
			]);
			authored.items[U.result].interval = phaseFn(U.resultPhase, 1000, []);
			const home = authored.spaces.find(({ uid }) => uid === U.home);
			if (home === undefined) throw new Error("Pulse fixture has no home.");
			const [clock, permit, tail] = [
				U.clock,
				U.permit,
				U.result,
			].map((itemUid, x) => ({
				itemUid,
				x,
				y: 0,
			}));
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
			const config = prepareGameConfigFn(
				withTestSpaceEntrancesFn(authored, [
					U.home,
				]),
			);
			const saved = (yield* createStartedEngineFixtureFx({
				config,
			})).readCheckpointFn();
			const findFn = (uid: number) => {
				const item = saved.state.items.find(({ itemUid }) => itemUid === uid);
				if (item === undefined) throw new Error("Pulse participants are absent.");
				return item;
			};
			const source = findFn(U.permit);
			const existing = findFn(U.result);
			const owner = findFn(U.clock);
			const restored = yield* restoreEngineFixtureFx(config, {
				...saved,
				state: {
					...saved.state,
					items: [
						source,
						existing,
						owner,
					],
				},
			});
			expect(restored.advanceFn().outcome.kind).toBe("ok");
			const final = restored.readCheckpointFn();
			const phaseOf = (id: number) =>
				final.state.items.find((item) => item.id === id)?.schedule?.[U.resultPhase]
					.remainingMs;
			expect(final.state.jobs).toEqual([]);
			expect(final.state.items.some(({ id }) => id === source.id)).toBe(false);
			expect(final.state.items.filter(({ itemUid }) => itemUid === U.result)).toHaveLength(
				1 + emitted,
			);
			expect(phaseOf(existing.id)).toBe(900);
			for (const item of final.state.items)
				if (item.itemUid === U.result && item.id !== existing.id)
					expect(phaseOf(item.id)).toBe(1000);
			expect(
				final.state.items.find(({ id }) => id === owner.id)?.schedule?.[U.interval]
					.remainingMs,
			).toBe(100);
			expect(
				saved.state.items.find(({ id }) => id === existing.id)?.schedule?.[U.resultPhase]
					.remainingMs,
			).toBe(1000);
		}),
);
