import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	configFn,
	itemOutcome,
	SettlementTestUids as U,
	spaceFn,
	tableFn,
} from "../OutcomeSettlement.test/fixture";

const exit = {
	type: "item",
	subject: "self",
	placement: "drop",
	destination: {
		type: "parent",
	},
} as const;
export const ParentLineUids = {
	visit: 201,
	home: 202,
	spawn: 203,
	invalid: 204,
} as const;
const P = ParentLineUids;
/** One bag (or two) at home whose Inventory holds dwarves that exit to their parent Board. */
export const setupFx = Effect.fn(function* (twoBags = false) {
	const config = configFn(
		tableFn([
			exit,
		]),
		3,
		[
			{
				uid: U.charge,
				initial: 7,
				min: 0,
			},
		],
	);
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Parent fixture lost its home.");
	home.board = [
		{
			itemUid: U.owner,
			x: 0,
			y: 0,
		},
		...(twoBags
			? [
					{
						itemUid: U.owner,
						x: 1,
						y: 0,
					},
				]
			: []),
	];
	const base = config.items[U.owner].production?.lines[0];
	if (base === undefined) throw new Error("Parent fixture lost its original line.");
	for (const [uid, outcome] of [
		[
			P.visit,
			tableFn([
				spaceFn({
					type: "inventory",
					spaceUid: U.room2,
				}),
			]),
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
			P.spawn,
			tableFn([
				{
					...itemOutcome,
					destination: {
						type: "parent",
					},
				},
			]),
		],
		[
			P.invalid,
			tableFn([
				itemOutcome,
				{
					...itemOutcome,
					destination: {
						type: "parent",
					},
				},
			]),
		],
	] as const)
		config.items[U.owner].production?.lines.push({
			...base,
			uid,
			outcome,
		});
	const prepared = prepareGameConfigFn(
		withTestSpaceEntrancesFn(config, [
			U.remote,
		]),
	);
	const engine = yield* createStartedEngineFixtureFx({
		config: prepared,
	});
	const initial = engine.readCheckpointFn();
	const bag = initial.state.items[0];
	if (bag === undefined) throw new Error("Parent fixture lost its bag.");
	const completeFn = (ownerItemId: number, productionUid: number) => {
		engine.resultFn(engine.startLineFn(ownerItemId, productionUid));
		const reply = engine.advanceFn();
		engine.resultFn(reply);
		return reply;
	};
	const roomFn = (ownerItemId: number) => {
		const room = engine
			.readCheckpointFn()
			.state.spaces.find(
				({ ownerId, creatingDef }) => ownerId === ownerItemId && creatingDef === U.room2,
			);
		if (room === undefined) throw new Error("Parent fixture lost its Inventory.");
		return room.id;
	};
	const spawnFn = (space: number, x = 0) => engine.spawnFn(U.owner, x, 0, space);
	const moveFn = (itemId: number, space: number, x = 0) =>
		engine.resultFn(
			engine.commandFn({
				op: "item.relocate",
				payload: {
					itemId,
					location: {
						space,
						position: {
							x,
							y: 0,
						},
					},
				},
			}),
		);
	return {
		engine,
		initial,
		bag,
		prepared,
		completeFn,
		roomFn,
		spawnFn,
		moveFn,
	};
});
