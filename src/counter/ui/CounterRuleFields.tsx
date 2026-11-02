import type { CounterRuleSchema } from "~/counter/schema/CounterRuleSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { CounterTargetControl } from "~/counter/ui/CounterTargetControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";

/** Counter comparisons retain the ordinary Rule hint and inversion owner. */
export const CounterRuleFields = ({
	value,
	ownerItem,
	validationIssues,
	onChangeFn,
}: {
	readonly value: CounterRuleSchema.Type;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "title" | "counters">;
	readonly validationIssues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: CounterRuleSchema.Type) => void;
}) => (
	<div
		className="grid min-w-0 gap-4"
		data-ui="CounterRuleFields"
	>
		<CounterTargetControl
			showTargetChoice={false}
			ownerItem={ownerItem}
			target={value.target}
			counterUid={value.counterUid}
			validationIssues={validationIssues}
			onChangeFn={(selected) =>
				onChangeFn({
					...value,
					...selected,
				})
			}
		/>
		<div className="grid grid-cols-2 items-start gap-4">
			<div className="grid grid-cols-2 items-start gap-3">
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
				<StudioChoiceControl
					label="Lower comparison"
					disabled={value.min === undefined}
					value={value.minInclusive ? "inclusive" : "exclusive"}
					error={readStudioFormValidationErrorFn(validationIssues, "minInclusive")}
					options={[
						{
							value: "inclusive",
							label: "At least",
						},
						{
							value: "exclusive",
							label: "More than",
						},
					]}
					onChangeFn={(comparison) =>
						onChangeFn({
							...value,
							minInclusive: comparison === "inclusive",
						})
					}
				/>
			</div>
			<div className="grid grid-cols-2 items-start gap-3">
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
				<StudioChoiceControl
					label="Upper comparison"
					disabled={value.max === undefined}
					value={value.maxInclusive ? "inclusive" : "exclusive"}
					error={readStudioFormValidationErrorFn(validationIssues, "maxInclusive")}
					options={[
						{
							value: "inclusive",
							label: "At most",
						},
						{
							value: "exclusive",
							label: "Less than",
						},
					]}
					onChangeFn={(comparison) =>
						onChangeFn({
							...value,
							maxInclusive: comparison === "inclusive",
						})
					}
				/>
			</div>
		</div>
	</div>
);
