import type { z } from "zod";
import { useCallback, useMemo, useRef, type PropsWithChildren } from "react";
import { isConditionReferencedFn } from "~studio/condition/fn/isConditionReferencedFn";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { useStore } from "@tanstack/react-form";
import { LineAuthoringContext } from "~studio/production-authoring/ui/LineAuthoringContext";

import { FormContext } from "~studio/item-authoring/ui/FormContext";

export const FormProvider = ({
	children,
	value,
}: PropsWithChildren<{
	readonly value: FormContext.Session;
}>) => {
	const conditionRuleKeys = useRef(new WeakMap<RuleSchema.Type, object>()).current;
	const values = useStore(value.form.store, (state) => state.values);
	const submissionAttempts = useStore(value.form.store, (state) => state.submissionAttempts);
	const onConditionChangeFn = useCallback(
		(condition: z.infer<typeof ConditionSchema>) => {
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
	const onConditionClearFn = useCallback(
		(uid: number) => {
			const draft = value.form.state.values;
			const saved = value.form.options.defaultValues?.conditions;
			if (saved?.some((entry) => entry.uid === uid) || isConditionReferencedFn(draft, uid))
				return;
			value.form.setFieldValue("conditions", (current) =>
				current.filter((entry) => entry.uid !== uid),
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
			selection: value.selection,
			onConditionChangeFn,
			onConditionClearFn,
			conditionRuleKeys,
		}),
		[
			values,
			value,
			submissionAttempts,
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
