import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { observeEngineBoardFx } from "~test/engine-worker/support/observeEngineBoardFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";

const U = {
	forge: 11,
	home: 21,
	remote: 23,
	line: 101,
} as const;
/** One zero-duration completion navigates to the remote global, then rebuilds it by name. */
const createRebuildConfigFn = (remoteInitialized: boolean) =>
	createTestConfigFn({
		items: [
			{
				uid: U.forge,
				production: {
					lines: [
						{
							uid: U.line,
							title: "Rebuild",
							runtimeMs: 0,
							input: [],
							outcome: tableFn([
								{
									type: "space",
									space: {
										type: "space",
										spaceUid: U.remote,
									},
								},
								{
									type: "space-reset",
									spaceUid: U.remote,
									targetSpaceUid: U.remote,
								},
							]),
						},
					],
				},
			},
		],
		spaces: [
			{
				uid: U.home,
				width: 5,
				height: 2,
				board: [
					{
						itemUid: U.forge,
						x: 0,
						y: 0,
					},
				],
			},
			{
				uid: U.remote,
				width: 5,
				height: 2,
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.home,
			initialSpaceUids: remoteInitialized
				? [
						U.home,
						U.remote,
					]
				: [
						U.home,
					],
		},
	});
const rebuildFx = Effect.fn(function* (remoteInitialized: boolean) {
	const fixture = yield* observeEngineBoardFx(createRebuildConfigFn(remoteInitialized));
	const baseline = fixture.readFn();
	fixture.consumeFn(baseline);
	const owner = fixture.readCheckpointFn().state.items[0];
	if (owner === undefined) throw new Error("The rebuild fixture lost its owner.");
	fixture.resultFn(fixture.startLineFn(owner.id, U.line));
	const paid = fixture.readCheckpointFn().state;
	const advance = fixture.advanceFn();
	fixture.resultFn(advance);
	return {
		baseline,
		paid,
		advance,
		after: fixture.readCheckpointFn().state,
		entered: fixture.readFn(),
	};
});

it.effect(
	"publishes the rebuilt notice and the live cue when a completion navigates to and rebuilds an existing global",
	() =>
		Effect.gen(function* () {
			const { baseline, entered } = yield* rebuildFx(true);
			const board = entered.view.board;
			const before = baseline.view.board;
			if (board === null || before === null)
				throw new Error("The rebuild fixture lost its observed Board.");
			expect(board.space).not.toBe(before.space);
			expect(board.spaceUid).toBe(U.remote);
			expect(board.boardEpoch).toBeGreaterThan(before.boardEpoch);
			expect(entered.reset).toBe(true);
			expect(entered.liveCurrentSpaceChanged).toEqual({
				sequence: entered.readSequence,
			});
			expect(board.navigationNotice).toEqual({
				sequence: entered.readSequence,
				reason: "rebuilt",
				destinationSpaceUid: U.remote,
			});
		}),
);

it.effect(
	"initializes and then resets the same global when a completion first navigates to it",
	() =>
		Effect.gen(function* () {
			const { paid, advance, after, entered } = yield* rebuildFx(false);
			expect(paid.spaces.some(({ creatingDef }) => creatingDef === U.remote)).toBe(false);
			const target = after.spaces.find(({ creatingDef }) => creatingDef === U.remote);
			if (target === undefined)
				throw new Error("The completion did not initialize the target Space.");

			expect(advance.events).toMatchObject([
				{
					type: "job:completed",
					jobId: paid.jobs[0]?.id,
				},
				{
					type: "space:init",
					space: target.id,
					spaceUid: U.remote,
				},
				{
					type: "space:reset",
					space: target.id,
					spaceUid: U.remote,
				},
				{
					type: "current-space:changed",
					previousSpace: paid.currentSpace,
					currentSpace: target.id,
				},
			]);
			expect(after.jobs).toEqual([]);
			expect(after.currentSpace).toBe(target.id);
			expect(entered.liveCurrentSpaceChanged).toEqual({
				sequence: entered.readSequence,
				initialized: true,
			});
		}),
);
