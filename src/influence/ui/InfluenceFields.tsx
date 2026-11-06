import { match } from "ts-pattern";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import type { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import type { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioDurationControl } from "~/studio-control/ui/StudioDurationControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";

/** One value-owned change; its Condition is read from the surrounding Item draft. */
export const InfluenceFields = ({
	value,
	target,
	validationIssues,
	onChangeFn,
}: {
	readonly value: InfluenceSchema.Type;
	readonly target: readInfluenceChangeLabelFn.Target;
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (value: InfluenceSchema.Type) => void;
}) => {
	const changeModifierFn = (modifier: InfluenceSchema.Type["modifier"]) =>
		onChangeFn({
			...value,
			modifier,
		});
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
				{match(value.modifier)
					.with(
						{
							type: "multiplier",
						},
						({ multiplier }) => (
							<StudioNumberControl
								name="influence-multiplier"
								label="Multiplier"
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"modifier",
									"multiplier",
								)}
								clearLabel="Clear"
								description="A positive factor applied before fixed adjustments. A factor of 0.5 halves the base value and 2 doubles it."
								min={0.001}
								step={0.01}
								value={multiplier}
								onChangeFn={(next) =>
									changeModifierFn({
										type: "multiplier",
										multiplier: next,
									})
								}
							/>
						),
					)
					.with(
						{
							type: "adjustment",
						},
						({ adjust }) =>
							target === "duration" ? (
								<StudioDurationControl
									name="influence-adjustment"
									label="Time adjustment (mm:ss)"
									error={readStudioFormValidationErrorFn(
										validationIssues,
										"modifier",
										"adjust",
									)}
									clearLabel="Clear"
									description="A negative value shortens duration. A positive value lengthens it."
									value={adjust}
									onChangeFn={(adjust) =>
										changeModifierFn({
											type: "adjustment",
											adjust,
										})
									}
								/>
							) : (
								<StudioNumberControl
									name="influence-adjustment"
									label="Adjustment"
									error={readStudioFormValidationErrorFn(
										validationIssues,
										"modifier",
										"adjust",
									)}
									clearLabel="Clear"
									description="A positive amount raises this bound and a negative amount lowers it. Fixed adjustments follow multipliers."
									min={-1_000_000}
									max={1_000_000}
									step={0.01}
									value={adjust}
									onChangeFn={(adjust) =>
										changeModifierFn({
											type: "adjustment",
											adjust,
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
