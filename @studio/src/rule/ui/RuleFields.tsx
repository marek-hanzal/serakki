import { CircleCheck, CircleX } from "lucide-react";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { readRuleQueryModeFn } from "~studio/rule/fn/readRuleQueryModeFn";
import { readRulePresentationFn } from "~studio/rule/fn/readRulePresentationFn";
import { RulePredicateFields } from "~studio/rule/ui/RulePredicateFields";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";

/** A Rule has one primitive fact, optional inversion, and one optional blocking hint. */
export const RuleFields = ({
	value,
	ownerItem,
	queryMode,
	onChangeFn,
	validationIssues = [],
}: {
	readonly value: RuleSchema.Type;
	readonly queryMode?: readRuleQueryModeFn.QueryMode;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "title" | "counters">;
	readonly onChangeFn: (value: RuleSchema.Type) => void;
	readonly validationIssues?: ReadonlyArray<StudioFormValidationIssue>;
}) => {
	const setHintFn = (text: string) => {
		const next = {
			...value,
		};
		if (text.trim() === "") delete next.hint;
		else next.hint = text;
		onChangeFn(next);
	};
	const presentation = readRulePresentationFn(value, queryMode);
	return (
		<div
			className="grid min-w-0 gap-5"
			data-ui="RuleFields"
		>
			<StudioChoiceControl
				label="This requirement…"
				error={readStudioFormValidationErrorFn(validationIssues, "not")}
				description="Choose whether this requirement must hold or whether you need the opposite. The description marks the opposite as NOT."
				value={value.not ? "not" : "direct"}
				options={[
					{
						value: "direct",
						label: "Must be met",
						icon: CircleCheck,
						description: "Require this check to pass.",
					},
					{
						value: "not",
						label: "Must not be met",
						icon: CircleX,
						description: "Require this check to fail.",
					},
				]}
				onChangeFn={(polarity) =>
					onChangeFn({
						...value,
						not: polarity === "not",
					})
				}
			/>
			<StudioTextControl
				label="Hint"
				error={readStudioFormValidationErrorFn(validationIssues, "hint")}
				description="Explain what blocks this requirement when it is not met."
				name="rule-hint"
				clearLabel="Clear"
				required={false}
				value={value.hint ?? ""}
				onChangeFn={setHintFn}
			/>
			<FormSectionDivider
				title={presentation.label}
				icon={presentation.icon}
				variant="secondary"
			/>
			<RulePredicateFields
				queryMode={queryMode}
				value={value}
				ownerItem={ownerItem}
				onChangeFn={onChangeFn}
				validationIssues={validationIssues}
			/>
		</div>
	);
};
