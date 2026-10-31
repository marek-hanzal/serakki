import type { CounterSchema } from "~/counter/schema/CounterSchema";
import { InfluenceBindingsControl } from "~/influence/ui/InfluenceBindingsControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";

/** One local definition participates in the surrounding Item's Save and Discard. */
export const CounterFields = ({
	value,
	validationIssues,
	onChangeFn,
}: {
	readonly value: CounterSchema.Type;
	readonly validationIssues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: CounterSchema.Type) => void;
}) => (
	<div
		className="grid min-w-0 gap-4"
		data-ui="CounterFields"
	>
		<StudioFormCard>
			<div className="grid grid-cols-2 items-start gap-4">
				<StudioTextControl
					label="Name"
					name={`counter-${value.uid}-name`}
					value={value.name}
					clearLabel="Clear"
					description="A unique name within this Item, such as energy or water-level. Use lowercase letters, digits, _ or -. References keep their identity when this name changes. Replacements transfer values between matching names."
					error={readStudioFormValidationErrorFn(validationIssues, "name")}
					onChangeFn={(name) =>
						onChangeFn({
							...value,
							name,
						})
					}
				/>
				<StudioTextControl
					label="Player name"
					name={`counter-${value.uid}-title`}
					value={value.title}
					clearLabel="Clear"
					description="The English name players see, such as Energy. Pack translations can give it a name in each supported language."
					error={readStudioFormValidationErrorFn(validationIssues, "title")}
					onChangeFn={(title) =>
						onChangeFn({
							...value,
							title,
						})
					}
				/>
			</div>
			<StudioNumberControl
				label="Initial value"
				name={`counter-${value.uid}-initial`}
				value={value.initial}
				step={0.01}
				min={-1_000_000}
				max={1_000_000}
				clearLabel="Clear"
				description="The value for a newly created instance. Enter it explicitly within the base bounds. Saved instances keep their current values."
				error={readStudioFormValidationErrorFn(validationIssues, "initial")}
				onChangeFn={(initial) =>
					onChangeFn({
						...value,
						initial,
					})
				}
			/>
			<div className="grid grid-cols-2 items-start gap-4">
				{(
					[
						"min",
						"max",
					] as const
				).map((bound) => (
					<StudioNumberControl
						key={bound}
						label={bound === "min" ? "Minimum" : "Maximum"}
						name={`counter-${value.uid}-${bound}`}
						value={value[bound] ?? Number.NaN}
						step={0.01}
						min={-1_000_000}
						max={1_000_000}
						required={false}
						clearLabel="Clear"
						description={
							bound === "min"
								? "Leave empty to allow negative values down to the technical limit. At least one bound is required."
								: "Leave empty for no authored upper bound. Values still stay within the technical limit."
						}
						error={readStudioFormValidationErrorFn(validationIssues, bound)}
						onChangeFn={(number) =>
							onChangeFn({
								...value,
								[bound]: Number.isNaN(number) ? undefined : number,
							})
						}
					/>
				))}
			</div>
		</StudioFormCard>
		<StudioFormCard>
			<StudioFormSectionDivider title="Influences" />
			<InfluenceBindingsControl
				consumer={{
					type: "counter",
					min: value.min,
					max: value.max,
				}}
				value={value.influences}
				error={readStudioFormValidationErrorFn(validationIssues, "influences")}
				onChangeFn={(influences) =>
					onChangeFn({
						...value,
						influences,
					})
				}
			/>
		</StudioFormCard>
	</div>
);
