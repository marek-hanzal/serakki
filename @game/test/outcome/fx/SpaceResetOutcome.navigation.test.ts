import { Effect } from "effect";
import { expect, it } from "vitest";
import { observeEngineBoardFx } from "~test/engine-worker/support/observeEngineBoardFx";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";

/** One zero-duration completion navigates to the remote global, then rebuilds it by name. */
const createRebuildConfigFn = (remoteInitialized: boolean) => {
	const config = createJobTestConfig(0);
	const forge = config.items[U.forge]!;
	const line = forge.production!.lines[0]!;
	line.input = [];
	line.runWhile = undefined;
	line.outcome = {
		type: "sequence",
		outcome: [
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
		],
	};
	config.start.initialSpaceUids = remoteInitialized
		? [
				U.home,
				U.remote,
			]
		: [
				U.home,
			];
	config.spaces.find(({ uid }) => uid === U.home)!.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
	];
	return config;
};
const rebuildFx = Effect.fn(function* (remoteInitialized: boolean) {
	const fixture = yield* observeEngineBoardFx(createRebuildConfigFn(remoteInitialized));
	const baseline = fixture.readFn();
	fixture.consumeFn(baseline);
	const owner = fixture.readCheckpointFn().state.items[0];
	if (owner === undefined) throw new Error("The rebuild fixture lost its owner.");
	expect(
		fixture.commandFn({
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
	const paid = fixture.readCheckpointFn().state;
	const advance = fixture.commandFn({
		op: "simulation.advance",
		payload: {
			steps: 1,
		},
	});
	expect(advance.outcome.kind).toBe("ok");
	return {
		baseline,
		paid,
		advance,
		after: fixture.readCheckpointFn().state,
		entered: fixture.readFn(),
	};
});

it("publishes the rebuilt notice and the live cue when a completion navigates to and rebuilds an existing global", async () => {
	await Effect.runPromise(
		Effect.scoped(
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
		),
	);
});

it("initializes and then resets the same global when a completion first navigates to it", async () => {
	const { paid, advance, after, entered } = await Effect.runPromise(
		Effect.scoped(rebuildFx(false)),
	);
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
});
