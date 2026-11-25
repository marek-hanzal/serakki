import type { ReplySchema } from "../../worker/schema/ReplySchema";
import { PatternProbe } from "../constant/PatternProbe";

/** The mask evaluates the empty test only after all required bits match. */
export const patternTotalsFn = (counts: ReplySchema.Type["counts"] | undefined) => {
	const before = counts?.populationBeforeMove ?? 0;
	const after = (counts?.populationAfterMove ?? 0) + (counts?.rollbacks ?? 0);
	const pulses = before + after;
	const pinnedContacts = counts?.pinnedContacts ?? 0;
	const { masks, typed } = PatternProbe;
	let requiredMatched = 0;
	let emptyMatched = 0;
	let typedMatched = pinnedContacts;
	for (const gate of masks) {
		requiredMatched +=
			Number(gate.requiredBeforeMove) * before + Number(gate.requiredAfterMove) * after;
		emptyMatched += Number(gate.beforeMove) * before + Number(gate.afterMove) * after;
	}
	for (const gate of typed)
		typedMatched += Number(gate.beforeMove) * before + Number(gate.afterMove) * after;
	const occupancy = masks.length * pulses;
	const typedChecks = typed.length * pulses + pinnedContacts;
	return {
		occupancy,
		typed: typedChecks,
		requiredMatched,
		requiredMissing: occupancy - requiredMatched,
		emptyMatched,
		emptyOccupied: requiredMatched - emptyMatched,
		typedMatched,
		typedRejected: typedChecks - typedMatched,
		sharedSnapshot: occupancy + typedChecks - pinnedContacts,
		splitSnapshot: pinnedContacts,
	};
};
