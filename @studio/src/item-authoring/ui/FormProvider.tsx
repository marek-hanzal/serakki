import type { z } from "zod";
import { useRef, type PropsWithChildren } from "react";
import { isConditionReferencedFn } from "~studio/condition/fn/isConditionReferencedFn";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { FormContext } from "~studio/item-authoring/ui/FormContext";

/** Shares one Item draft and its Condition registry writes with every control the form nests. */
export const FormProvider = ({
	children,
	value,
}: PropsWithChildren<{
	readonly value: Omit<
		FormContext.Session,
		"onConditionChangeFn" | "onConditionClearFn" | "conditionRuleKeys"
	>;
}>) => {
	const conditionRuleKeys = useRef(new WeakMap<RuleSchema.Type, object>()).current;
	const { updateFn, saved } = value;
	return (
		<FormContext
			value={{
				...value,
				conditionRuleKeys,
				onConditionChangeFn: (condition: z.infer<typeof ConditionSchema>) =>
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
				onConditionClearFn: (uid: number) =>
					updateFn((current) =>
						saved.conditions.some((entry) => entry.uid === uid) ||
						isConditionReferencedFn(current, uid)
							? current
							: {
									...current,
									conditions: current.conditions.filter(
										(entry) => entry.uid !== uid,
									),
								},
					),
			}}
		>
			{children}
		</FormContext>
	);
};
