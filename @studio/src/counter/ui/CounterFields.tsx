import { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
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
		<StudioRootCard dataUi="StudioFormCard">
			<CounterPicker
				value={value.uid}
				field={InitialCounterSchema.shape.uid}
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
				clearLabel="Clear"
				field={InitialCounterSchema.shape.initial}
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
								required={false}
								clearLabel="Clear"
								field={InitialCounterSchema.shape[bound]}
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
		</StudioRootCard>
	</div>
);
