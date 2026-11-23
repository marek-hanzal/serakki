import type { z } from "zod";
import { useCallback, useMemo, useRef, type PropsWithChildren } from "react";
import { isConditionReferencedFn } from "~studio/condition/fn/isConditionReferencedFn";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { LineAuthoringContext } from "~studio/production-authoring/ui/LineAuthoringContext";
import { FormContext } from "~studio/item-authoring/ui/FormContext";

/** Shares one Item draft with section leaves and the Line, Outcome and Condition controls they nest. */
export const FormProvider = ({
	children,
	value,
}: PropsWithChildren<{
	readonly value: FormContext.Session;
}>) => {
	const conditionRuleKeys = useRef(new WeakMap<RuleSchema.Type, object>()).current;
	const { updateFn, saved } = value;
	const onConditionChangeFn = useCallback(
		(condition: z.infer<typeof ConditionSchema>) =>
			updateFn((current) => ({
				...current,
				conditions: current.conditions.some(({ uid }) => uid === condition.uid)
					? current.conditions.map((entry) =>
							entry.uid === condition.uid ? condition : entry,
						)
					: [
							...current.conditions,
							condition,
						],
			})),
		[
			updateFn,
		],
	);
	const onConditionClearFn = useCallback(
		(uid: number) =>
			updateFn((current) =>
				saved.conditions.some((entry) => entry.uid === uid) ||
				isConditionReferencedFn(current, uid)
					? current
					: {
							...current,
							conditions: current.conditions.filter((entry) => entry.uid !== uid),
						},
			),
		[
			updateFn,
			saved.conditions,
		],
	);
	const authoring = useMemo<LineAuthoringContext.Value>(
		() => ({
			definitions: value.value,
			selfItem: value.value,
			values: value.value,
			validationIssues: value.validationIssues,
			submissionAttempts: value.saveAttempts,
			selection: value.selection,
			onConditionChangeFn,
			onConditionClearFn,
			conditionRuleKeys,
		}),
		[
			value.value,
			value.validationIssues,
			value.saveAttempts,
			value.selection,
			onConditionChangeFn,
			onConditionClearFn,
			conditionRuleKeys,
		],
	);
	return (
		<FormContext value={value}>
			<LineAuthoringContext value={authoring}>{children}</LineAuthoringContext>
		</FormContext>
	);
};
