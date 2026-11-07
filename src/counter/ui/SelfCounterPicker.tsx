import type { ReactNode } from "react";
import { readSelfCounterChoicesFn } from "~/counter/fn/readSelfCounterChoicesFn";
import { CounterPicker } from "~/counter/ui/CounterPicker";
import { useLineAuthoringItems } from "~/production-authoring/ui/useLineAuthoringItems";

/** Counter namespaces follow every actual consumer subject, including interaction counterparts. */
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
	const { selfSubjects } = useLineAuthoringItems();
	const choices = readSelfCounterChoicesFn(selfSubjects);
	return (
		<CounterPicker
			value={value}
			itemUid={choices.itemUid}
			commonCounters={choices.counters}
			description={description}
			emptyLabel="No Counters available on this action's Self."
			error={error}
			onChangeFn={onChangeFn}
		/>
	);
};
