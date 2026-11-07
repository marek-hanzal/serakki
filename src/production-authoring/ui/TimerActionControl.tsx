import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { ImmediateActionControl } from "./ImmediateActionControl";
import { useLineAuthoring } from "./useLineAuthoring";

type Props =
	| {
			readonly kind: "interval";
			readonly value: ProductionDraft.Interval;
			readonly onChangeFn: (value: ProductionDraft.Interval) => void;
	  }
	| {
			readonly kind: "lifetime";
			readonly value: ProductionDraft.Lifetime;
			readonly onChangeFn: (value: ProductionDraft.Lifetime) => void;
	  };

/** Timer fields retain duration when the action changes. */
export const TimerActionControl = (props: Props) => {
	const { kind, value } = props;
	const { selection } = useLineAuthoring();
	if (kind === "interval")
		return (
			<ImmediateActionControl
				allowRolls
				label="On pulse"
				openAction="open interval action"
				outcomesDescription="Run Outcomes on each pulse. Use rolls or weighted sets for chance."
				availableDescription="On each pulse, run the Outcomes only if this Condition passes."
				value={value.type === undefined ? value.lines : value}
				initialOutcomeIndex={selection.outcomeIndex}
				directOwnerIsSelf
				onChangeFn={(action) =>
					props.onChangeFn({
						...(Array.isArray(action) || action === undefined
							? {
									lines: action ?? [],
								}
							: action),
						intervalMs: value.intervalMs,
					})
				}
			/>
		);
	return (
		<ImmediateActionControl
			label="On expiry"
			openAction="open lifetime action"
			outcomesDescription="Run Outcomes in order when the timer ends."
			availableDescription="Run the Outcomes only when this Condition passes at expiry."
			value={value.type === "sequence" ? value : value.lines}
			initialOutcomeIndex={selection.outcomeIndex}
			directOwnerIsSelf
			onChangeFn={(action) =>
				props.onChangeFn({
					...(Array.isArray(action) || action === undefined
						? {
								lines: action ?? [],
							}
						: action),
					durationMs: value.durationMs,
				})
			}
		/>
	);
};
