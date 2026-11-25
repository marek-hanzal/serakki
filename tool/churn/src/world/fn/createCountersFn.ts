import { AtmosphereProbe } from "../../coverage/constant/AtmosphereProbe";
import { ClockProbe } from "../../coverage/constant/ClockProbe";
import { CounterRangeProbe } from "../../coverage/constant/CounterRangeProbe";
import { HintProbe } from "../../coverage/constant/HintProbe";
import { LogicProbe } from "../../coverage/constant/LogicProbe";
import { PatternProbe } from "../../coverage/constant/PatternProbe";
import { PopulationProbe } from "../../coverage/constant/PopulationProbe";
import { PrerequisiteProbe } from "../../coverage/constant/PrerequisiteProbe";
import { ReachProbe } from "../../coverage/constant/ReachProbe";
import { placePresenceCountersFn } from "../../coverage/fn/placePresenceCountersFn";
import { Uids } from "../constant/Uids";

/** Defines the fixture Counters and places the presence probes around the 64-bit mask boundary. */
export const createCountersFn = () => {
	const counters = placePresenceCountersFn([
		{
			uid: Uids.holderCounter,
			title: "Container pulses",
		},
		{
			uid: Uids.coverageGate,
			title: "Signed pulse value",
		},
		{
			uid: Uids.contactCounter,
			title: "Counter at Move contact",
		},
		...CounterRangeProbe.gates.map(({ counterUid, title }) => ({
			uid: counterUid,
			title,
		})),
		...ClockProbe.windows.map(({ counterUid, title }) => ({
			uid: counterUid,
			title,
		})),
		...AtmosphereProbe.gates.map(({ counterUid, title }) => ({
			uid: counterUid,
			title,
		})),
		...PopulationProbe.ranges.map(({ counterUid, title }) => ({
			uid: counterUid,
			title,
		})),
		...ReachProbe.ranges.map(({ counterUid, title }) => ({
			uid: counterUid,
			title,
		})),
		...PatternProbe.gates.map(({ counterUid, title }) => ({
			uid: counterUid,
			title,
		})),
		...LogicProbe.gates.map(({ counterUid, title }) => ({
			uid: counterUid,
			title,
		})),
		...PrerequisiteProbe.gates.map(({ counterUid, title }) => ({
			uid: counterUid,
			title,
		})),
		...HintProbe.gates.map(({ counterUid, title }) => ({
			uid: counterUid,
			title,
		})),
	]);
	return [
		...counters,
		{
			uid: Uids.receiveCounter,
			title: "Courier contact and processing",
		},
		{
			uid: Uids.intervalCounter,
			title: "Kiln lane pulses",
		},
		{
			uid: Uids.holdWorkCounter,
			title: "Completed held work",
		},
		{
			uid: Uids.holdPulseCounter,
			title: "Workshop clock pulses",
		},
		{
			uid: Uids.benchSwitchCounter,
			title: "Finished switch operations",
		},
		{
			uid: Uids.deadlineCounter,
			title: "Timed latch",
		},
		{
			uid: Uids.courierSeal,
			title: "Courier seal",
		},
	];
};
