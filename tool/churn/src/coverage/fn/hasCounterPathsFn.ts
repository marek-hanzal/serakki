import { Uids } from "../../world/constant/Uids";
import { HasCounterProbe } from "../constant/HasCounterProbe";
import { HintProbe } from "../constant/HintProbe";
import { LogicProbe } from "../constant/LogicProbe";
import { PrerequisiteProbe } from "../constant/PrerequisiteProbe";

type Branch = {
	readonly trueHits: number;
	readonly falseHits: number;
};

/** Counts HasCounter dispatch separately from the native lookup shared with numeric prerequisites. */
export const hasCounterPathsFn = (
	pulses: number,
	resetContacts: number,
	native:
		| {
				readonly hasCounterCase: Branch;
				readonly hasCounterSnapshot: Branch;
				readonly presence: {
					readonly mask: Branch;
					readonly listMatch: Branch;
				};
		  }
		| undefined,
) => {
	const ruleReads = [
		...HasCounterProbe.targets.map(({ uid }) => uid),
		...LogicProbe.gates.flatMap(({ visits }) => [
			...visits,
		]),
		...HintProbe.tickReads,
		...HintProbe.statusReads,
	];
	const reads = [
		...ruleReads,
		...PrerequisiteProbe.scans,
	];
	const listMatch = reads.filter((uid) => uid === Uids.listCounterOnProbe).length;
	const listMiss = reads.filter((uid) => uid === Uids.listCounterOnCompanion).length;
	const presence = native?.presence;
	// Each reset contact checks the receiver's list Counter and the absent Walker mask bit.
	const contactReads = 2 * resetContacts;
	return [
		{
			path: "HasCounter rule dispatch",
			checks: ruleReads.length * pulses + contactReads,
			hits: native?.hasCounterCase.trueHits,
		},
		{
			path: "HasCounter reads Self from a shared snapshot",
			checks: ruleReads.length * pulses,
			hits: native?.hasCounterSnapshot.trueHits,
		},
		{
			path: "HasCounter reads the new receiver at Move contact",
			checks: contactReads,
			hits: native?.hasCounterSnapshot.falseHits,
		},
		{
			path: "Counter presence mask lookup",
			checks: (reads.length - listMatch - listMiss) * pulses + resetContacts,
			hits: presence?.mask.trueHits,
		},
		{
			path: "Counter presence list match",
			checks: listMatch * pulses + resetContacts,
			hits: presence?.listMatch.trueHits,
		},
		{
			path: "Counter presence list miss",
			checks: listMiss * pulses,
			// Each list lookup stops at its first match or leaves without one.
			hits: presence && presence.mask.falseHits - presence.listMatch.trueHits,
		},
	];
};
