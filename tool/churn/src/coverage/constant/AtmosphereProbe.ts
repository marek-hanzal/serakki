import { GameClock } from "~/game-time/constant/GameClock";
import { Uids } from "../../world/constant/Uids";
import { ClockProbe } from "./ClockProbe";

const origin = {
	type: "origin",
} as const;
const outbox = {
	type: "space",
	spaceUid: Uids.outbox,
} as const;
const gates = [
	{
		title: "Origin sees the transition target",
		space: origin,
		atmosphereUid: Uids.clockAtmosphere,
		late: "differsInAtmosphere",
		midnight: "matchesAtmosphere",
	},
	{
		title: "Origin sees the target's midnight phase",
		space: origin,
		atmosphereUid: Uids.clockAtmosphere,
		phaseUid: Uids.atmosphereMidnightPhase,
		late: "differsInAtmosphere",
		midnight: "matchesPhase",
	},
	{
		title: "Named outbox enters the last phase",
		space: outbox,
		atmosphereUid: Uids.clockAtmosphere,
		phaseUid: Uids.atmosphereLatePhase,
		late: "matchesPhase",
		midnight: "differsInPhase",
	},
	{
		title: "Named outbox enters the midnight phase",
		space: outbox,
		atmosphereUid: Uids.clockAtmosphere,
		phaseUid: Uids.atmosphereMidnightPhase,
		late: "differsInPhase",
		midnight: "matchesPhase",
	},
	{
		title: "Compact layout is absent as a named global",
		space: {
			type: "space",
			spaceUid: Uids.compactBoard,
		},
		atmosphereUid: Uids.atmosphere,
		late: "missingSpace",
		midnight: "missingSpace",
	},
	{
		title: "Named reach Board retains the default Atmosphere",
		space: {
			type: "space",
			spaceUid: Uids.reachBoard,
		},
		atmosphereUid: Uids.atmosphere,
		late: "matchesAtmosphere",
		midnight: "matchesAtmosphere",
	},
] as const;

const ambient = {
	color: "#FFFFFF",
	intensity: 1,
};
const frame = {
	maxBrightness: 1,
	bloom: 0,
	saturation: 1,
	board: ambient,
	items: ambient,
};

const definition = {
	uid: Uids.clockAtmosphere,
	title: "Midnight timeline",
	lighting: {
		shadowCapacity: 1,
		phases: [
			{
				uid: Uids.atmosphereMidnightPhase,
				title: "Midnight",
				timeOfDayMs: 0,
				frame,
				blend: {
					durationMs: 0,
				},
			},
			{
				uid: Uids.atmosphereMorningPhase,
				title: "Morning contact",
				timeOfDayMs: ClockProbe.contactStartMs + GameClock.MsPerStep,
				frame,
				blend: {
					durationMs: 0,
				},
			},
			{
				uid: Uids.atmosphereLatePhase,
				title: "Last Tick of the day",
				timeOfDayMs: ClockProbe.lateMs,
				frame,
				blend: {
					durationMs: 0,
				},
			},
		],
	},
};

const change = {
	title: "Only the default origin may start the handoff",
	conditionUid: Uids.setAtmosphereCondition,
	counterUid: Uids.setAtmosphereHits,
	root: {
		type: "atmosphere-phase",
		space: origin,
		atmosphereUid: Uids.atmosphere,
	},
	late: "matchesAtmosphere",
	midnight: "differsInAtmosphere",
} as const;

/** A named timeline stays fixed while the origin switches to the same Atmosphere during a live handoff. */
export const AtmosphereProbe = {
	definition,
	durationMs: 4 * GameClock.MsPerStep,
	change,
	gates: [
		change,
		...gates.map(({ title, late, midnight, ...rule }, index) => ({
			title,
			root: {
				type: "atmosphere-phase" as const,
				...rule,
			},
			conditionUid: Uids.firstAtmosphereGate + 2 * index,
			counterUid: Uids.firstAtmosphereGate + 2 * index + 1,
			late,
			midnight,
		})),
	],
} as const;
