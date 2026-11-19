import { useMemo } from "react";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { ConditionControl } from "~studio/condition/ui/ConditionControl";
import { OutcomeControl } from "./OutcomeControl";
import { LineAuthoringContext } from "./LineAuthoringContext";
import { useLineAuthoring } from "./useLineAuthoring";
/** A pulse directly evaluates its gate and Outcomes inside one Interval identity. */
export const TimerActionControl = ({
	value,
	onChangeFn,
}: {
	readonly value: ProductionDraft.Interval;
	readonly onChangeFn: (value: ProductionDraft.Interval) => void;
}) => {
	const authoring = useLineAuthoring();
	const scoped = useMemo(
		() => ({
			...authoring,
			ownerIsSelf: true,
			selection: authoring.selection.intervalUid === value.uid ? authoring.selection : {},
		}),
		[
			authoring,
			value.uid,
		],
	);
	return (
		<LineAuthoringContext.Provider value={scoped}>
			<ConditionControl
				label="Available"
				optional
				value={value.available}
				description="Attempt the Outcomes when this Condition passes; otherwise wait for the next period."
				onChangeFn={(available) =>
					onChangeFn({
						...value,
						available,
					})
				}
			/>
			<OutcomeControl
				value={value.type === undefined ? undefined : value}
				initialOpen={scoped.selection.outcomeIndex !== undefined}
				onChangeFn={(plan) =>
					onChangeFn({
						...plan,
						uid: value.uid,
						intervalMs: value.intervalMs,
						available: value.available,
					})
				}
			/>
		</LineAuthoringContext.Provider>
	);
};
