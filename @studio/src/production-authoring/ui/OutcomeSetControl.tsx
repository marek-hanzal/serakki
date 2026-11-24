import { WeightedOutcomeSchema } from "~/outcome/schema/WeightedOutcomeSchema";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import { RollList } from "~studio/production-authoring/ui/RollList";
import { ConditionControl } from "~studio/condition/ui/ConditionControl";
import { OutcomeList } from "~studio/production-authoring/ui/OutcomeList";
import { match } from "ts-pattern";

/** A weighted alternative adds selection gates to direct Outcomes or chance Rolls. */
export const OutcomeSetControl = ({
	path,
	showWeight,
	initialRollIndex,
	initialOutcomeIndex,
	onChangeFn,
	value,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
	readonly showWeight: boolean;
	readonly initialRollIndex?: number;
	readonly initialOutcomeIndex?: number;
	readonly onChangeFn: (set: ProductionDraft.OutcomeSet) => void;
	readonly value: ProductionDraft.OutcomeSet;
}) => {
	const { issues: validationIssues } = useFormValidation(path);
	return (
		<section
			className="grid gap-3"
			data-ui="StudioOutcomeSetFields"
		>
			{showWeight ? (
				<StudioNumberControl
					field={WeightedOutcomeSchema.options[0].shape.weight}
					error={readStudioFormValidationErrorFn(validationIssues, "weight")}
					label="Set weight"
					value={value.weight}
					onChangeFn={(weight) =>
						onChangeFn({
							...value,
							weight,
						})
					}
				/>
			) : null}
			<ConditionControl
				label="Available"
				optional
				value={value.available}
				error={readStudioFormValidationErrorFn(validationIssues, "available")}
				field={WeightedOutcomeSchema.options[0].shape.available}
				onChangeFn={(available) =>
					onChangeFn({
						...value,
						available,
					})
				}
			/>
			{match(value)
				.with(
					{
						type: "sequence",
					},
					(sequence) => (
						<OutcomeList
							path={[
								...path,
								"outcome",
							]}
							initialOutcomeIndex={initialOutcomeIndex}
							value={sequence.outcome}
							onChangeFn={(outcome) =>
								onChangeFn({
									...sequence,
									outcome,
								})
							}
						/>
					),
				)
				.with(
					{
						type: "roll",
					},
					(rolls) => (
						<RollList
							path={[
								...path,
								"roll",
							]}
							initialRollIndex={initialRollIndex}
							initialOutcomeIndex={initialOutcomeIndex}
							value={rolls.roll}
							onChangeFn={(roll) =>
								onChangeFn({
									...rolls,
									roll,
								})
							}
						/>
					),
				)
				.exhaustive()}
		</section>
	);
};
