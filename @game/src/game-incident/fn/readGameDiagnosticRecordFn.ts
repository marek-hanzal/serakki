import { diagnosticRecordLengthLimit } from "~/application-diagnostics/constant/diagnosticRecordLengthLimit";
import { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { type DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { type GameDiagnosticFailure } from "~/game-incident/type/GameDiagnosticFailure";
type CollectionBudget = {
	remaining: number;
	truncated: boolean;
};

// Only complete typed members enter the wire projection. Generic normalization can
// remove required fields or silently shorten identities, making the session unreadable.
const readCollectionFn = <Value>(values: readonly Value[], budget: CollectionBudget): Value[] => {
	const retained: Value[] = [];
	if (values.length > 100) budget.truncated = true;
	for (const value of values.slice(0, 100)) {
		if (!DiagnosticValueSchema.safeParse(value).success) {
			budget.truncated = true;
			continue;
		}
		const length = JSON.stringify(value).length + (retained.length === 0 ? 0 : 1);
		if (length > budget.remaining) {
			budget.truncated = true;
			continue;
		}
		budget.remaining -= length;
		retained.push(value);
	}
	return retained;
};

export namespace readGameDiagnosticRecordFn {
	export interface Props {
		readonly sessionId: string;
		readonly failure: GameDiagnosticFailure;
		readonly lastCommitted: DiagnosticValueSchema.Type;
		readonly lastCommittedTruncated: boolean;
	}
}

/** Projects known session structure within its complete transport budget without changing identities. */
export const readGameDiagnosticRecordFn = (
	props: readGameDiagnosticRecordFn.Props,
): DiagnosticRecordSchema.Type => {
	const { failure } = props;
	const relatedItems: GameDiagnosticFailure["relatedItems"][number][] = [];
	const data = {
		source: failure.source,
		error: failure.error,
		errorTruncated: failure.errorTruncated,
		sequence: failure.sequence,
		lastCommitted: props.lastCommitted,
		lastCommittedTruncated: props.lastCommittedTruncated,
		relatedItems,
		relatedItemsTruncated: false,
	};
	const record = {
		category: [
			"game",
			"fatal",
		],
		event: "session-failed",
		level: "fatal",
		sessionId: props.sessionId,
		data,
	} satisfies DiagnosticRecordSchema.Type;
	// Error and state already have their own budgets. Reserve the real envelope
	// before admitting references, including JSON escaping and separators.
	const budget = {
		remaining: diagnosticRecordLengthLimit - JSON.stringify(record).length,
		truncated: failure.relatedItemsTruncated,
	};
	data.relatedItems = readCollectionFn(failure.relatedItems, budget);
	data.relatedItemsTruncated = budget.truncated;
	return record;
};
