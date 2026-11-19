import type { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { CounterPicker } from "~studio/counter/ui/CounterPicker";

/** One local definition participates in the surrounding Item's Save and Discard. */
export const CounterFields = ({
	value,
	validationIssues,
	onChangeFn,
}: {
	readonly value: InitialCounterSchema.Type;
	readonly validationIssues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: InitialCounterSchema.Type) => void;
}) => (
	<div
		className="grid min-w-0 gap-4"
		data-ui="CounterFields"
	>
		<StudioFormCard>
			<CounterPicker
				value={value.uid}
				description="Choose a catalogue Counter for this Item's initial equipment."
				error={readStudioFormValidationErrorFn(validationIssues, "uid")}
				onChangeFn={(uid) =>
					onChangeFn({
						...value,
						uid,
					})
				}
			/>
			<StudioNumberControl
				label="Initial value"
				name={`counter-${value.uid}-initial`}
				value={value.initial}
				step={0.01}
				min={-1_000_000}
				max={1_000_000}
				clearLabel="Clear"
				description="The value for a newly created instance. Enter it explicitly within the bounds. Saved instances keep their current values."
				error={readStudioFormValidationErrorFn(validationIssues, "initial")}
				onChangeFn={(initial) =>
					onChangeFn({
						...value,
						initial,
					})
				}
			/>
			<div className="grid gap-3">
				{(
					[
						"min",
						"max",
					] as const
				).map((bound) => {
					const limit = value[bound];
					return (
						<div
							key={bound}
							className="min-w-0"
						>
							<StudioNumberControl
								label={bound === "min" ? "Minimum" : "Maximum"}
								name={`counter-${value.uid}-${bound}`}
								value={limit ?? Number.NaN}
								step={0.01}
								min={-1_000_000}
								max={1_000_000}
								required={false}
								clearLabel="Clear"
								description={
									bound === "min"
										? "Leave empty to allow negative values down to the technical limit. At least one bound is required."
										: "Leave empty to allow values up to the technical limit."
								}
								error={readStudioFormValidationErrorFn(validationIssues, bound)}
								onClearFn={
									limit === undefined
										? undefined
										: () =>
												onChangeFn({
													...value,
													[bound]: undefined,
												})
								}
								onChangeFn={(limit) => {
									if (value[bound] === undefined && Number.isNaN(limit)) return;
									onChangeFn({
										...value,
										[bound]: limit,
									});
								}}
							/>
						</div>
					);
				})}
			</div>
		</StudioFormCard>
	</div>
);
