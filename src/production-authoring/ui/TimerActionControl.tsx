import { match } from "ts-pattern";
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
	const interval = kind === "interval";
	return (
		<ImmediateActionControl
			label={interval ? "On pulse" : "On expiry"}
			openAction={`open ${kind} action`}
			outcomesDescription={
				interval
					? "Run Outcomes in order on each pulse."
					: "Run Outcomes in order when the timer ends."
			}
			availableDescription={
				interval
					? "On each pulse, run the Outcomes only if this Condition passes."
					: "Run the Outcomes only when this Condition passes at expiry."
			}
			value={value.type === "sequence" ? value : value.lines}
			initialOutcomeIndex={selection.outcomeIndex}
			directOwnerIsSelf
			onChangeFn={(action) => {
				const fields =
					Array.isArray(action) || action === undefined
						? {
								lines: action ?? [],
							}
						: action;
				match(props)
					.with(
						{
							kind: "interval",
						},
						({ value, onChangeFn }) =>
							onChangeFn({
								...fields,
								intervalMs: value.intervalMs,
							}),
					)
					.with(
						{
							kind: "lifetime",
						},
						({ value, onChangeFn }) =>
							onChangeFn({
								...fields,
								durationMs: value.durationMs,
							}),
					)
					.exhaustive();
			}}
		/>
	);
};
