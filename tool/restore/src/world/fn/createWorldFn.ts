import { createBoardEntranceFn } from "../../../../engine-run/src/world/fn/createBoardEntranceFn";
import type { z } from "zod";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GameClock } from "~/game-time/constant/GameClock";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import { Timing } from "../constant/Timing";
import { Uids } from "../constant/Uids";
import { createItemsFn } from "./createItemsFn";

/** The dock starts occupied. The other Boards carry configurable populations of working timers. */
export const createWorldFn = ({
	width,
	height,
	spaces,
	workersPerSpace,
}: ScenarioSchema.Type["world"]) => {
	const workers = Array.from(
		{
			length: workersPerSpace,
		},
		(_, cell) => ({
			itemUid: Uids.worker,
			x: cell % width,
			y: Math.floor(cell / width),
		}),
	);
	const boards = Array.from(
		{
			length: spaces,
		},
		(_, index) => ({
			uid: Uids.home + index,
			title: `Workshop ${index + 1}`,
			width,
			height,
			atmosphereUid: Uids.daylight,
			board:
				index === 0
					? [
							...workers,
							{
								itemUid: Uids.dispatcher,
								x: workersPerSpace % width,
								y: Math.floor(workersPerSpace / width),
							},
						]
					: workers,
		}),
	);
	return {
		meta: {
			id: "game:restore",
			title: "Restore",
			defaultSpaceSize: {
				width,
				height,
			},
		},
		resources: {},
		groups: [],
		counters: [
			{
				uid: Uids.workCounter,
				title: "Work",
			},
		],
		materials: [
			{
				uid: Uids.material,
				artworkUid: Uids.artwork,
				title: "Fixture",
			},
		],
		atmospheres: [
			Uids.daylight,
			Uids.dusk,
		].map((uid) => ({
			uid,
			title: uid === Uids.daylight ? "Daylight" : "Dusk",
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
		})),
		start: {
			timeOfDayMs: GameClock.DayMs - Timing.blockedTick * GameClock.MsPerStep,
			currentSpaceUid: Uids.home,
		},
		spaces: [
			...boards,
			{
				uid: Uids.sink,
				title: "Dock",
				width: 1,
				height: 1,
				atmosphereUid: Uids.daylight,
				board: [
					{
						itemUid: Uids.plug,
						x: 0,
						y: 0,
					},
				],
			},
		],
		items: {
			...createItemsFn(),
			15: createBoardEntranceFn(
				15,
				Uids.material,
				boards.map(({ uid }) => uid),
			),
		},
	} satisfies z.input<GameConfigSchema>;
};
