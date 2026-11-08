import type { ReactNode } from "react";
import { readSelfCounterChoicesFn } from "~/counter/fn/readSelfCounterChoicesFn";
import { CounterPicker } from "~/counter/ui/CounterPicker";
import { useLineAuthoringItems } from "~/production-authoring/ui/useLineAuthoringItems";

/** Counter choices require a permitted namespace, independently of matched participant count. */
export const SelfCounterPicker = ({
	value,
	description,
	error,
	onChangeFn,
}: {
	readonly value: string;
	readonly description: ReactNode;
	readonly error?: string;
	readonly onChangeFn: (uid: string) => void;
}) => {
	const { selfSubjects, countersAllowed } = useLineAuthoringItems();
	const choices = readSelfCounterChoicesFn({
		subjects: selfSubjects,
		countersAllowed,
	});
	return (
		<CounterPicker
			value={value}
			itemUid={choices.itemUid}
			commonCounters={choices.counters}
			description={description}
			emptyLabel="No Counters available. Counterparty Counters require an Item selector."
			error={error}
			onChangeFn={onChangeFn}
		/>
	);
};
