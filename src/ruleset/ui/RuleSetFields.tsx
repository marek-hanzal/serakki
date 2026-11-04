import { useContext } from "react";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { CircleCheck, CircleX, ListChecks } from "lucide-react";
import { useRef } from "react";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import {
	RuleFields,
	readRuleAddOptionsFn,
	readRuleIconFn,
	readRuleLabelFn,
	readRuleQueryModeFn,
} from "~/rule/ui/RuleFields";
import { readRuleSentenceFn } from "~/rule/ui/RuleSummary";
import type { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import { RuleSetHelp } from "~/ruleset/ui/RuleSetHelp";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { Status } from "~/ui/ui/Status";

/** Edits one inline AND group; its ancestor owns the draft and submitted feedback. */
export const RuleSetFields = ({
	value,
	ownerItem,
	validationIssues,
	onChangeFn,
}: {
	readonly value: RuleSetSchema.Type;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "title" | "counters">;
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (value: RuleSetSchema.Type) => void;
}) => {
	const panels = useContext(StudioFormPanelsContext);
	const project = useStudioProject();
	const rules = value.rules;
	// Draft references retain presentation across sibling edits without storing another Rule kind.
	const queryPresentations = useRef(new WeakMap<RuleSchema.Type, RuleFields.QueryMode>());
	const sentences = rules.map((rule) => readRuleSentenceFn(rule, project.config, ownerItem));
	const focusRequest = useFormValidationFocus(value, "rules");

	return (
		<div
			className="grid min-w-0 gap-4"
			data-ui="RuleSetFields"
		>
			<StudioFormCard>
				<StudioTextControl
					name={`ruleset-${value.uid}-title`}
					label="Name"
					clearLabel="Clear"
					value={value.title}
					error={readStudioFormValidationErrorFn(validationIssues, "title")}
					onChangeFn={(title) =>
						onChangeFn({
							...value,
							title,
						})
					}
				/>
				<StudioChoiceControl
					label="This group…"
					value={value.not ? "not" : "direct"}
					error={readStudioFormValidationErrorFn(validationIssues, "not")}
					description="Must be met: all Rules pass. Must not be met: at least one Rule fails. Each Rule's own negation applies first."
					options={[
						{
							value: "direct",
							label: "Must be met",
							icon: CircleCheck,
						},
						{
							value: "not",
							label: "Must not be met",
							icon: CircleX,
						},
					]}
					onChangeFn={(polarity) =>
						onChangeFn({
							...value,
							not: polarity === "not",
						})
					}
				/>
			</StudioFormCard>
			<StudioCollectionSelector
				panel={
					panels === undefined
						? undefined
						: {
								title: "Rules",
								entryTitle: "Rule",
								openLabel: "View rules",
								openAction: "open group rules",
								createLabel: "Create rule",
								icon: ListChecks,
							}
				}
				label="Rules"
				addChoiceTitle="Add a Rule"
				dataUi="RuleSetRules"
				onMoveFn={(from, to) =>
					onChangeFn({
						...value,
						rules: editStudioCollectionFn(rules, {
							type: "move",
							from,
							to,
						}),
					})
				}
				count={rules.length}
				navigationCard
				navigationHeader={
					<StudioFormSectionDivider
						title="Rules"
						icon={ListChecks}
						description={RuleSetHelp.rules.content}
						variant="secondary"
					/>
				}
				error={readStudioFormValidationErrorFn(validationIssues, "rules")}
				focusRequest={focusRequest}
				itemLabelFn={(index) => `Rule ${index + 1}`}
				itemMetaFn={(index) => sentences[index]?.text}
				itemSearchTermsFn={(index) => {
					const rule = rules[index];
					return rule === undefined
						? []
						: [
								readRuleLabelFn(rule),
							];
				}}
				renderItemContentFn={(index, label) => (
					<div className="grid min-w-0 flex-1 gap-1 py-0.5">
						<span className="text-sm font-semibold text-foreground">{label}</span>
						<p className="text-xs leading-6 text-muted [overflow-wrap:anywhere]">
							{sentences[index]?.content}
						</p>
					</div>
				)}
				addOptions={readRuleAddOptionsFn(
					(rule, mode) => {
						if (mode !== undefined) queryPresentations.current.set(rule, mode);
						onChangeFn({
							...value,
							rules: [
								...rules,
								rule,
							],
						});
					},
					ownerItem === undefined ? "space" : "item",
				)}
				onDuplicateFn={(index) => {
					const rule = rules[index];
					if (rule !== undefined) {
						const copy = structuredClone(rule);
						const mode =
							queryPresentations.current.get(rule) ?? readRuleQueryModeFn(rule);
						if (mode !== undefined) queryPresentations.current.set(copy, mode);
						onChangeFn({
							...value,
							rules: [
								...rules.slice(0, index + 1),
								copy,
								...rules.slice(index + 1),
							],
						});
					}
				}}
				onRemoveFn={(index) =>
					onChangeFn({
						...value,
						rules: rules.filter((_, current) => current !== index),
					})
				}
			>
				{(index) => {
					const rule = rules[index];
					if (rule === undefined) return null;
					const queryMode =
						queryPresentations.current.get(rule) ?? readRuleQueryModeFn(rule);
					return (
						<StudioFormCard>
							<StudioFormSectionDivider
								title={`Rule ${index + 1} — ${readRuleLabelFn(rule, queryMode)}`}
								icon={readRuleIconFn(rule, queryMode)}
								variant="secondary"
							/>
							<RuleFields
								ownerItem={ownerItem}
								value={rule}
								queryMode={queryMode}
								validationIssues={readStudioFormValidationIssuesFn(
									validationIssues,
									[
										"rules",
										index,
									],
								)}
								onChangeFn={(replacement) => {
									if (queryMode !== undefined)
										queryPresentations.current.set(replacement, queryMode);
									onChangeFn({
										...value,
										rules: rules.map((current, currentIndex) =>
											currentIndex === index ? replacement : current,
										),
									});
								}}
							/>
						</StudioFormCard>
					);
				}}
			</StudioCollectionSelector>
			{panels === undefined && rules.length === 0 ? (
				<Status
					icon={ListChecks}
					size="large"
					variant="flat"
					title="Add a Rule"
				/>
			) : null}
		</div>
	);
};
