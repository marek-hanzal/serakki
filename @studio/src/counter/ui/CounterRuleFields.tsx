import type { z } from "zod";
import { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import { CounterPicker } from "~studio/counter/ui/CounterPicker";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from "lucide-react";

/** Counter comparisons retain the ordinary Rule hint and inversion owner. */
export const CounterRuleFields = ({
	value,
	validationIssues,
	onChangeFn,
}: {
	readonly value: z.infer<typeof CounterRuleSchema>;
	readonly validationIssues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: z.infer<typeof CounterRuleSchema>) => void;
}) => (
	<div
		className="grid min-w-0 gap-4"
		data-ui="CounterRuleFields"
	>
		<CounterPicker
			value={value.counterUid}
			field={CounterRuleSchema.shape.counterUid}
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
					required={false}
					clearLabel="Clear"
					field={CounterRuleSchema.shape.min}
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
					required={false}
					clearLabel="Clear"
					field={CounterRuleSchema.shape.max}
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
