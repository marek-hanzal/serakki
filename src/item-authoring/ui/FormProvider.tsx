import { useCallback, useMemo, type PropsWithChildren } from "react";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { useStore } from "@tanstack/react-form";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";

import { ItemCountersControl } from "~/item-authoring/ui/ItemCountersControl";
import { FormContext } from "~/item-authoring/ui/FormContext";

// Rules can open the Item's Counter editor, whose Influences can in turn edit Conditions.
const renderCounterPickerFn = (counterUid: string, onSelectFn: (uid: string) => void) => (
	<ItemCountersControl
		counterUid={counterUid}
		onSelectCounterFn={onSelectFn}
	/>
);

export const FormProvider = ({
	children,
	value,
}: PropsWithChildren<{
	readonly value: FormContext.Session;
}>) => {
	const values = useStore(value.form.store, (state) => state.values);
	const submissionAttempts = useStore(value.form.store, (state) => state.submissionAttempts);
	const onConditionChangeFn = useCallback(
		(condition: ConditionSchema.Type) => {
			value.form.setFieldValue("conditions", (current) =>
				current.some(({ uid }) => uid === condition.uid)
					? current.map((entry) => (entry.uid === condition.uid ? condition : entry))
					: [
							...current,
							condition,
						],
			);
		},
		[
			value.form,
		],
	);
	const authoring = useMemo<LineAuthoringContext.Value>(
		() => ({
			definitions: values,
			selfItem: values,
			values,
			validationIssues: value.validationIssues,
			submissionAttempts,
			selection: value,
			onConditionChangeFn,
			renderCounterPickerFn,
		}),
		[
			values,
			value,
			submissionAttempts,
			onConditionChangeFn,
		],
	);
	return (
		<FormContext value={value}>
			<LineAuthoringContext value={authoring}>{children}</LineAuthoringContext>
		</FormContext>
	);
};
