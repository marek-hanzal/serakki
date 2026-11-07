import { useMemo } from "react";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { ImmediateActionControl } from "./ImmediateActionControl";
import { LineAuthoringContext } from "./LineAuthoringContext";
import { useLineAuthoring } from "./useLineAuthoring";

/** Keep action edits and exact nested navigation inside one immutable Interval identity. */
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
			selection: authoring.selection.intervalUid === value.uid ? authoring.selection : {},
		}),
		[
			authoring,
			value.uid,
		],
	);
	return (
		<LineAuthoringContext.Provider value={scoped}>
			<ImmediateActionControl
				allowRolls
				label="On pulse"
				openAction="open interval action"
				outcomesDescription="Run Outcomes on each pulse. Use rolls or weighted sets for chance."
				availableDescription="On each pulse, attempt the Outcomes when this Condition passes."
				value={value.type === undefined ? value.lines : value}
				initialOutcomeIndex={scoped.selection.outcomeIndex}
				directOwnerIsSelf={authoring.ownerIsSelf}
				onChangeFn={(action) =>
					onChangeFn({
						...(Array.isArray(action) || action === undefined
							? {
									lines: action ?? [],
								}
							: action),
						uid: value.uid,
						intervalMs: value.intervalMs,
					})
				}
			/>
		</LineAuthoringContext.Provider>
	);
};
