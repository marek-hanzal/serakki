import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
import type { z } from "zod";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	configFn,
	itemOutcome,
	SettlementTestUids as U,
	spaceFn,
	tableFn,
} from "../OutcomeSettlement.test/fixture";

const previous = spaceFn("previous");
export const PreviousLineUids = {
	toB: 801,
	mixed: 802,
	home: 803,
	roundTrip: 804,
	blocked: 805,
	first: 806,
} as const;
const P = PreviousLineUids;
/** One owner at home with return-navigation Lines; `duration` applies to its ordinary Run Line. */
export const setupFx = Effect.fn(function* (width = 3, duration = 0) {
	const config = configFn(
		tableFn([
			previous,
		]),
		width,
	);
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Previous fixture has no home.");
	home.board = [
		{
			itemUid: U.owner,
			x: 0,
			y: 0,
		},
	];
	const line = config.items[U.owner].production?.lines[0];
	if (line === undefined) throw new Error("Previous fixture has no Run Line.");
	line.runtimeMs = duration;
	const recipes: [
		number,
		z.infer<typeof OutcomePlanSchema>,
	][] = [
		[
			P.toB,
			tableFn([
				spaceFn({
					type: "space",
					spaceUid: U.room7,
				}),
			]),
		],
		[
			P.mixed,
			{
				type: "roll" as const,
				roll: [
					{
						chance: 100,
						outcome: [
							spaceFn({
								type: "space",
								spaceUid: U.room9,
							}),
							previous,
						],
					},
					{
						chance: 100,
						outcome: [
							previous,
						],
					},
				],
			},
		],
		[
			P.home,
			tableFn([
				spaceFn({
					type: "space",
					spaceUid: U.home,
				}),
			]),
		],
		[
			P.roundTrip,
			tableFn([
				previous,
				spaceFn({
					type: "space",
					spaceUid: U.home,
				}),
			]),
		],
		[
			P.blocked,
			tableFn([
				previous,
				itemOutcome,
			]),
		],
		[
			P.first,
			tableFn([
				spaceFn({
					type: "space",
					spaceUid: U.room4,
				}),
				previous,
				itemOutcome,
			]),
		],
	];
	for (const [uid, outcome] of recipes)
		config.items[U.owner].production?.lines.push({
			...line,
			uid,
			runtimeMs: 0,
			outcome,
		});
	const prepared = prepareGameConfigFn(
		withTestSpaceEntrancesFn(config, [
			U.room2,
			U.room4,
			U.room7,
			U.room9,
		]),
	);
	const engine = yield* createStartedEngineFixtureFx({
		config: prepared,
	});
	const initial = engine.readCheckpointFn();
	const owner = initial.state.items[0];
	if (owner === undefined) throw new Error("Previous fixture has no owner.");
	const roomFn = (uid: number) => {
		const row = initial.state.spaces.find(
			({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === uid,
		);
		if (row === undefined) throw new Error("Previous fixture has no requested room.");
		return row.id;
	};
	const finishFn = (uid: number) => {
		engine.resultFn(engine.startLineFn(owner.id, uid));
		engine.resultFn(engine.advanceFn());
	};
	return {
		engine,
		owner,
		initial,
		roomFn,
		finishFn,
		prepared,
	};
});
