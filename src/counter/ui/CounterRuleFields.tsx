import type { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import type { readSelfCounterChoicesFn } from "~/counter/fn/readSelfCounterChoicesFn";
import { CounterPicker } from "~/counter/ui/CounterPicker";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from "lucide-react";

/** Counter comparisons retain the ordinary Rule hint and inversion owner. */
export const CounterRuleFields = ({
	value,
	selfCounters,
	validationIssues,
	onChangeFn,
}: {
	readonly value: CounterRuleSchema.Type;
	readonly selfCounters?: readSelfCounterChoicesFn.Result;
	readonly validationIssues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: CounterRuleSchema.Type) => void;
}) => (
	<div
		className="grid min-w-0 gap-4"
		data-ui="CounterRuleFields"
	>
		<CounterPicker
			value={value.counterUid}
			itemUid={selfCounters?.itemUid}
			commonCounters={selfCounters?.counters}
			description="Choose the Counter to check on the Item running this action."
			emptyLabel="No Counters available."
			error={readStudioFormValidationErrorFn(validationIssues, "counterUid")}
			onChangeFn={(counterUid) =>
				onChangeFn({
					...value,
					counterUid,
				})
			}
		/>
		<div className="grid gap-4">
			<div className="grid grid-cols-2 items-start gap-3">
				<StudioChoiceControl
					label="Lower comparison"
					disabled={value.min === undefined}
					value={value.minInclusive ? "inclusive" : "exclusive"}
					error={readStudioFormValidationErrorFn(validationIssues, "minInclusive")}
					options={[
						{
							value: "inclusive",
							label: "At least",
							icon: ChevronLast,
							description: "Allow values equal to or above the minimum.",
						},
						{
							value: "exclusive",
							label: "More than",
							icon: ChevronRight,
							description: "Require a value strictly above the minimum.",
						},
					]}
					onChangeFn={(comparison) =>
						onChangeFn({
							...value,
							minInclusive: comparison === "inclusive",
						})
					}
				/>
				<StudioNumberControl
					label="Minimum value"
					value={value.min ?? Number.NaN}
					step={0.01}
					min={-1_000_000}
					max={1_000_000}
					required={false}
					clearLabel="Clear"
					description="The lower comparison value. Leave empty to use only a maximum. At least one comparison bound is required."
					error={readStudioFormValidationErrorFn(validationIssues, "min")}
					onChangeFn={(min) =>
						onChangeFn({
							...value,
							min: Number.isNaN(min) ? undefined : min,
						})
					}
				/>
			</div>
			<div className="grid grid-cols-2 items-start gap-3">
				<StudioChoiceControl
					label="Upper comparison"
					disabled={value.max === undefined}
					value={value.maxInclusive ? "inclusive" : "exclusive"}
					error={readStudioFormValidationErrorFn(validationIssues, "maxInclusive")}
					options={[
						{
							value: "inclusive",
							label: "At most",
							icon: ChevronFirst,
							description: "Allow values equal to or below the maximum.",
						},
						{
							value: "exclusive",
							label: "Less than",
							icon: ChevronLeft,
							description: "Require a value strictly below the maximum.",
						},
					]}
					onChangeFn={(comparison) =>
						onChangeFn({
							...value,
							maxInclusive: comparison === "inclusive",
						})
					}
				/>
				<StudioNumberControl
					label="Maximum value"
					value={value.max ?? Number.NaN}
					step={0.01}
					min={-1_000_000}
					max={1_000_000}
					required={false}
					clearLabel="Clear"
					description="The upper comparison value. Leave empty to use only a minimum. Equal included bounds require that exact value."
					error={readStudioFormValidationErrorFn(validationIssues, "max")}
					onChangeFn={(max) =>
						onChangeFn({
							...value,
							max: Number.isNaN(max) ? undefined : max,
						})
					}
				/>
			</div>
		</div>
	</div>
);
