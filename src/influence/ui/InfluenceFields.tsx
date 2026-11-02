import { match } from "ts-pattern";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioSecondsControl } from "~/studio-control/ui/StudioSecondsControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";

/** One consumer-owned change; its Condition is read from the surrounding Item draft. */
export const InfluenceFields = ({
	value,
	validationIssues,
	onChangeFn,
}: {
	readonly value: InfluenceSchema.Type;
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (value: InfluenceSchema.Type) => void;
}) => {
	const modifier = value.modifier;
	return (
		<div
			className="grid gap-4"
			data-ui="InfluenceFields"
		>
			<StudioFormCard>
				<StudioTextControl
					name="influence-title"
					label="Name"
					error={readStudioFormValidationErrorFn(validationIssues, "title")}
					clearLabel="Clear"
					description="A recognizable name for this positive or negative influence."
					value={value.title}
					onChangeFn={(title) =>
						onChangeFn({
							...value,
							title,
						})
					}
				/>
				<ConditionControl
					label="Condition"
					value={value.conditionUid}
					error={readStudioFormValidationErrorFn(validationIssues, "conditionUid")}
					onChangeFn={(conditionUid) =>
						onChangeFn({
							...value,
							conditionUid,
						})
					}
				/>
			</StudioFormCard>
			<StudioFormCard>
				<StudioFormSectionDivider title="Change" />
				{match(modifier)
					.with(
						{
							type: "counter-multiplier",
						},
						(current) => (
							<StudioNumberControl
								name="influence-counter-multiplier"
								label={`${current.bound === "min" ? "Minimum" : "Maximum"} multiplier`}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"modifier",
									"multiplier",
								)}
								clearLabel="Clear"
								description="A positive factor applied to this Counter bound. Multipliers combine before fixed adjustments. A missing bound cannot be multiplied."
								min={0.001}
								step={0.01}
								value={current.multiplier}
								onChangeFn={(multiplier) =>
									onChangeFn({
										...value,
										modifier: {
											...current,
											multiplier,
										},
									})
								}
							/>
						),
					)
					.with(
						{
							type: "counter-adjustment",
						},
						(current) => (
							<StudioNumberControl
								name="influence-counter-adjustment"
								label={`${current.bound === "min" ? "Minimum" : "Maximum"} adjustment`}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"modifier",
									"adjust",
								)}
								clearLabel="Clear"
								description="A positive amount raises this bound; a negative amount lowers it. Fixed adjustments follow multipliers. A missing bound cannot be adjusted."
								min={-1_000_000}
								max={1_000_000}
								step={0.01}
								value={current.adjust}
								onChangeFn={(adjust) =>
									onChangeFn({
										...value,
										modifier: {
											...current,
											adjust,
										},
									})
								}
							/>
						),
					)
					.with(
						{
							type: "duration-multiplier",
						},
						(current) => (
							<StudioNumberControl
								name="influence-multiplier"
								label="Duration multiplier"
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"modifier",
									"multiplier",
								)}
								clearLabel="Clear"
								description="A positive factor: 0.5 halves duration, 1 leaves it unchanged, and 2 doubles it."
								min={0.001}
								step={0.01}
								value={current.multiplier}
								onChangeFn={(multiplier) =>
									onChangeFn({
										...value,
										modifier: {
											...current,
											multiplier,
										},
									})
								}
							/>
						),
					)
					.with(
						{
							type: "duration-adjustment",
						},
						(current) => (
							<StudioSecondsControl
								name="influence-adjustment"
								label="Time adjustment (seconds)"
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"modifier",
									"adjustMs",
								)}
								clearLabel="Clear"
								description="A negative value shortens duration; a positive value lengthens it."
								value={current.adjustMs / 1000}
								onChangeFn={(seconds) =>
									onChangeFn({
										...value,
										modifier: {
											...current,
											adjustMs: Math.round(seconds * 1000),
										},
									})
								}
							/>
						),
					)
					.exhaustive()}
			</StudioFormCard>
		</div>
	);
};
