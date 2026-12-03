// long-file: 259 lines; one authored Churn project combines the warehouse layouts and fixed probe Boards.
import { createBoardEntranceFn } from "../../../../engine-run/src/world/fn/createBoardEntranceFn";
import type { z } from "zod";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { AllocationProbe } from "../../coverage/constant/AllocationProbe";
import { AtmosphereProbe } from "../../coverage/constant/AtmosphereProbe";
import { NavigationProbe } from "../../coverage/constant/NavigationProbe";
import { ReachProbe } from "../../coverage/constant/ReachProbe";
import { RoutingProbe } from "../../coverage/constant/RoutingProbe";
import { TransportProbe } from "../../coverage/constant/TransportProbe";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import { Materials } from "../constant/Materials";
import { Uids } from "../constant/Uids";
import { createCountersFn } from "./createCountersFn";
import { createItemsFn } from "./createItemsFn";

/** Empty globals hold the replaceable roots. Each Inventory repeats a workshop and Move lanes. */
export const createWorldFn = ({ world, production, rollbackBoards }: ScenarioSchema.Type) => {
	const { width, height, globalSpaces, producersPerInventory: producers, movePairs } = world;
	const dimensions = {
		width,
		height,
		atmosphereUid: Uids.atmosphere,
	};
	const globals = Array.from(
		{
			length: globalSpaces,
		},
		(_, index) => ({
			...dimensions,
			uid: Uids.firstGlobal + index,
			title: `Warehouse ${index + 1}`,
			board: [],
		}),
	);
	const motion = Array.from(
		{
			length: movePairs,
		},
		(_, index) => index * 3,
	).flatMap((y) => [
		{
			itemUid: Uids.walker,
			x: 0,
			y,
		},
		{
			itemUid: Uids.target,
			x: 2,
			y,
		},
	]);
	// Each workshop has enough Ore to pay once normally and once before teardown.
	const stock = Array.from(
		{
			length: 1 + 3 * producers,
		},
		(_, index) => {
			const cell = width * 3 * movePairs + index;
			return {
				itemUid: index === 0 ? Uids.holder : index <= producers ? Uids.producer : Uids.ore,
				x: cell % width,
				y: Math.floor(cell / width),
			};
		},
	);
	const guide = createBoardEntranceFn(4_000_000_000, Uids.material, [
		...globals.map(({ uid }) => uid),
		Uids.sink,
		Uids.outbox,
		Uids.coverageBoard,
		Uids.reachBoard,
		Uids.orderBoard,
		Uids.receiveBoard,
		Uids.intervalBoard,
		Uids.holdBoard,
		Uids.maskedLane,
	]);
	return {
		meta: {
			id: "game:churn",
			title: "Churn",
			defaultSpaceSize: {
				width,
				height,
			},
		},
		resources: {},
		music: {
			defaultPlaylistUid: Uids.shipmentPlaylist,
			playlists: {
				[Uids.shipmentPlaylist]: {
					title: "Dispatch ambience",
					tracks: [],
				},
				[Uids.workshopPlaylist]: {
					title: "Workshop ambience",
					tracks: [],
				},
			},
		},
		groups: [
			...AllocationProbe.groups,
			{
				uid: Uids.billets,
				title: "Billets",
			},
			{
				uid: Uids.populationGroup,
				title: "Population markers and companions",
			},
			{
				uid: Uids.reachGroup,
				title: "Reach probe and markers",
			},
		],
		counters: createCountersFn(),
		materials: [
			...Materials,
		],
		atmospheres: [
			AtmosphereProbe.definition,
			{
				uid: Uids.atmosphere,
				title: "Default",
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
			},
		],
		start: {
			timeOfDayMs: 0,
			currentSpaceUid: Uids.firstGlobal,
		},
		spaces: [
			...globals,
			RoutingProbe.space,
			TransportProbe.inventory,
			...NavigationProbe.spaces.map(({ board, ...space }) => ({
				...space,
				board: [
					...board,
				],
			})),
			{
				uid: Uids.holdBoard,
				title: "Player workshop Board",
				width: 3,
				height: 1,
				atmosphereUid: Uids.atmosphere,
				board: [],
			},
			{
				uid: Uids.intervalBoard,
				title: "Kiln pulse lane",
				width: 4,
				height: 1,
				atmosphereUid: Uids.atmosphere,
				board: [],
			},
			{
				uid: Uids.receiveBoard,
				title: "Courier receiving lane",
				width: 3,
				height: 1,
				atmosphereUid: Uids.atmosphere,
				board: [],
			},
			{
				uid: Uids.orderBoard,
				title: "Dispatch workshop",
				width: 5,
				height: 1,
				atmosphereUid: Uids.atmosphere,
				board: [],
			},
			{
				uid: Uids.reachBoard,
				title: "Reach observation",
				width: ReachProbe.width,
				height: ReachProbe.height,
				atmosphereUid: Uids.atmosphere,
				board: [],
			},
			{
				uid: Uids.coverageBoard,
				title: "Condition observation",
				width: 4,
				height: 1,
				atmosphereUid: Uids.atmosphere,
				board: [],
			},
			{
				uid: Uids.spaceContactLayout,
				title: "Reset contact lane",
				width: 5,
				height: 1,
				atmosphereUid: Uids.atmosphere,
				board: [
					{
						itemUid: Uids.spaceContactTarget,
						x: 3,
						y: 0,
					},
				],
			},
			{
				uid: Uids.compactBoard,
				title: "Sealed warehouse",
				width: 1,
				height: 1,
				atmosphereUid: Uids.atmosphere,
				board: [
					{
						itemUid: Uids.resetMarker,
						x: 0,
						y: 0,
					},
				],
			},
			{
				uid: Uids.outbox,
				title: "Shipment outbox",
				width: 6,
				height: 1,
				atmosphereUid: Uids.clockAtmosphere,
				board: [],
			},
			{
				uid: Uids.sink,
				title: "Single-cell cargo sink",
				width: 1,
				height: 1,
				atmosphereUid: Uids.atmosphere,
				board: [
					{
						itemUid: Uids.plug,
						x: 0,
						y: 0,
					},
				],
			},
			{
				...dimensions,
				uid: Uids.inventory,
				title: "Workshop Inventory",
				board: [
					...motion,
					...stock,
				],
			},
		],
		items: {
			...createItemsFn(production, world.inventoryDepth, rollbackBoards),
			[guide.uid]: guide,
		},
	} satisfies z.input<GameConfigSchema>;
};
