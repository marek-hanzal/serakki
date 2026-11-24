// long-file: 272 lines; one exhaustive decision over Rule primitives: each branch edits exactly one variant of the same Rule draft.
import { match } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { HasCounterRuleSchema } from "~/counter/schema/HasCounterRuleSchema";
import { RangeSchema } from "~/production-condition/schema/RangeSchema";
import { RuleSchema } from "~/rule/schema/RuleSchema";
import { readFieldMetaFn } from "~studio/studio-control/fn/readFieldMetaFn";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { CounterPicker } from "~studio/counter/ui/CounterPicker";
import { CounterRuleFields } from "~studio/counter/ui/CounterRuleFields";
import { ConditionRangeControl } from "~studio/condition/ui/ConditionRangeControl";
import { QueryDistanceControl } from "~studio/item-query/ui/QueryDistanceControl";
import { SelectorControl } from "~studio/item-definition/ui/SelectorControl";
import { readRuleQueryModeFn } from "~studio/rule/fn/readRuleQueryModeFn";
import { AtmospherePhaseRuleFields } from "~studio/rule/ui/AtmospherePhaseRuleFields";
import { PatternRuleFields } from "~studio/rule/ui/PatternRuleFields";
import { SpaceSelector } from "~studio/space-authoring/ui/SpaceSelector";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioTimeInput } from "~studio/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";

const timeRuleShape = RuleSchema.options[6].shape;

/** One editor per Rule primitive; Range Rules present their count through the creation alias. */
export const RulePredicateFields = ({
	value,
	ownerItem,
	queryMode,
	onChangeFn,
	validationIssues,
}: {
	readonly value: RuleSchema.Type;
	readonly queryMode?: readRuleQueryModeFn.QueryMode;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "title" | "counters">;
	readonly onChangeFn: (value: RuleSchema.Type) => void;
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
}) => {
	const { config } = useStudioProject();
	return match(value)
		.with(
			{
				type: "in-space",
			},
			(rule) => (
				<SpaceSelector
					spaces={config.spaces}
					value={rule.spaceUid}
					// SpaceSelector falls back to the selected Space's size, so the field text is passed explicitly.
					description={readFieldMetaFn(RuleSchema.options[1].shape.spaceUid).description}
					error={readStudioFormValidationErrorFn(validationIssues, "spaceUid")}
					onChangeFn={(spaceUid) =>
						onChangeFn({
							...rule,
							spaceUid,
						})
					}
				/>
			),
		)
		.with(
			{
				type: "atmosphere-phase",
			},
			(rule) => (
				<AtmospherePhaseRuleFields
					value={rule}
					validationIssues={validationIssues}
					onChangeFn={onChangeFn}
				/>
			),
		)
		.with(
			{
				type: "has-counter",
			},
			(rule) => (
				<CounterPicker
					value={rule.counterUid}
					field={HasCounterRuleSchema.shape.counterUid}
					error={readStudioFormValidationErrorFn(validationIssues, "counterUid")}
					onChangeFn={(counterUid) =>
						onChangeFn({
							...rule,
							counterUid,
						})
					}
				/>
			),
		)

		.with(
			{
				type: "counter",
			},
			(rule) => (
				<CounterRuleFields
					value={rule}
					validationIssues={validationIssues}
					onChangeFn={(replacement) =>
						onChangeFn({
							...rule,
							...replacement,
						})
					}
				/>
			),
		)
		.with(
			{
				type: "pattern",
			},
			(rule) => (
				<PatternRuleFields
					value={rule}
					ownerItem={ownerItem}
					validationIssues={validationIssues}
					onChangeFn={(replacement) =>
						onChangeFn({
							...rule,
							...replacement,
						})
					}
				/>
			),
		)
		.with(
			{
				type: "time",
			},
			(rule) => {
				const fromError = readStudioFormValidationErrorFn(validationIssues, "min");
				const toError = readStudioFormValidationErrorFn(validationIssues, "max");
				return (
					<div className="grid grid-cols-2 gap-4">
						<StudioValueField
							label="From"
							error={
								fromError === undefined ? undefined : "Enter a valid time of day."
							}
							// The schema owns the meaning; the clock input adds its format hint.
							description={
								<>
									{readFieldMetaFn(timeRuleShape.min).description} Enter 6 for
									06:00, or 06:30.
								</>
							}
							required
						>
							<StudioTimeInput
								clearLabel="Clear"
								invalid={fromError !== undefined}
								time={rule.min}
								name="rule-time-from"
								title="From"
								onChangeFn={(min) =>
									onChangeFn({
										...rule,
										min,
									})
								}
							/>
						</StudioValueField>
						<StudioValueField
							label="Until"
							error={toError === undefined ? undefined : "Enter a valid time of day."}
							field={timeRuleShape.max}
							required
						>
							<StudioTimeInput
								clearLabel="Clear"
								invalid={toError !== undefined}
								time={rule.max}
								name="rule-time-to"
								title="Until"
								onChangeFn={(max) =>
									onChangeFn({
										...rule,
										max,
									})
								}
							/>
						</StudioValueField>
					</div>
				);
			},
		)
		.with(
			{
				type: "range",
			},
			(rule) => (
				<>
					<SelectorControl
						label="Match by"
						referenceLabel="Selector"
						afterType={
							<QueryDistanceControl
								allowSpaces
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"query",
									"distance",
								)}
								value={rule.query.distance}
								onChangeFn={(distance) =>
									onChangeFn({
										...rule,
										query: {
											...rule.query,
											distance,
										},
									})
								}
							/>
						}
						error={readStudioFormValidationErrorFn(
							validationIssues,
							"query",
							"selector",
						)}
						clearLabel="Clear"
						value={rule.query.selector}
						onChangeFn={(selector) =>
							onChangeFn({
								...rule,
								query: {
									...rule.query,
									selector,
								},
							})
						}
					/>
					{match(queryMode ?? readRuleQueryModeFn(rule))
						.with("count", () => (
							<StudioNumberControl
								label="Exact count"
								error={
									readStudioFormValidationErrorFn(validationIssues, "min") ??
									readStudioFormValidationErrorFn(validationIssues, "max")
								}
								clearLabel="Clear"
								field={RangeSchema.shape.min}
								value={rule.min ?? Number.NaN}
								onChangeFn={(count) =>
									onChangeFn({
										...rule,
										min: count,
										max: count,
									})
								}
							/>
						))
						.with("range", () => (
							<ConditionRangeControl
								value={rule}
								minimumError={readStudioFormValidationErrorFn(
									validationIssues,
									"min",
								)}
								maximumError={readStudioFormValidationErrorFn(
									validationIssues,
									"max",
								)}
								onChangeFn={(range) =>
									onChangeFn({
										...rule,
										min: range.min,
										max: range.max,
									})
								}
							/>
						))
						.otherwise(() => null)}
				</>
			),
		)
		.exhaustive();
};
