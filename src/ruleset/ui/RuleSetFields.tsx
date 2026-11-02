import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ArrowDown, ArrowUp, ListChecks } from "lucide-react";
import { useState } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import {
	RuleFields,
	readRuleAddOptionsFn,
	readRuleIconFn,
	readRuleLabelFn,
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
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import type { useStudioCollectionSelectorController } from "~/studio-control/ui/useStudioCollectionSelectorController";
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
	const project = useStudioProject();
	const rules = value.rules;
	const firstIssue = validationIssues[0];
	const invalidIndex = firstIssue?.path[0] === "rules" ? firstIssue.path[1] : undefined;
	const sentences = rules.map((rule) => readRuleSentenceFn(rule, project.config, ownerItem));
	const [focusRequest, setFocusRequestFn] =
		useState<useStudioCollectionSelectorController.FocusRequest>();
	const moveRuleFn = (from: number, to: number) => {
		if (to < 0 || to >= rules.length) return;
		const next = [
			...rules,
		];
		const [rule] = next.splice(from, 1);
		if (rule === undefined) return;
		next.splice(to, 0, rule);
		onChangeFn({
			...value,
			rules: next,
		});
		setFocusRequestFn((current) => ({
			index: to,
			attempt: (current?.attempt ?? 0) + 1,
		}));
	};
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
			</StudioFormCard>
			<StudioCollectionSelector
				label="Rules"
				dataUi="RuleSetRules"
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
				focusRequest={
					typeof invalidIndex === "number"
						? {
								index: invalidIndex,
								attempt: 0,
							}
						: focusRequest
				}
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
					(rule) =>
						onChangeFn({
							...value,
							rules: [
								...rules,
								rule,
							],
						}),
					ownerItem === undefined ? "space" : "item",
				)}
				onDuplicateFn={(index) => {
					const rule = rules[index];
					if (rule !== undefined)
						onChangeFn({
							...value,
							rules: [
								...rules.slice(0, index + 1),
								structuredClone(rule),
								...rules.slice(index + 1),
							],
						});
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
					return (
						<StudioFormCard>
							<StudioFormSectionDivider
								title={`Rule ${index + 1} — ${readRuleLabelFn(rule)}`}
								icon={readRuleIconFn(rule)}
								variant="secondary"
								action={
									<div className="flex gap-1">
										<StudioIconButton
											data-action={`move rule ${index + 1} up`}
											title="Move up"
											disabled={index === 0}
											onClick={() => moveRuleFn(index, index - 1)}
										>
											<ArrowUp className="size-4" />
										</StudioIconButton>
										<StudioIconButton
											data-action={`move rule ${index + 1} down`}
											title="Move down"
											disabled={index === rules.length - 1}
											onClick={() => moveRuleFn(index, index + 1)}
										>
											<ArrowDown className="size-4" />
										</StudioIconButton>
									</div>
								}
							/>
							<RuleFields
								ownerItem={ownerItem}
								value={rule}
								validationIssues={readStudioFormValidationIssuesFn(
									validationIssues,
									[
										"rules",
										index,
									],
								)}
								onChangeFn={(replacement) =>
									onChangeFn({
										...value,
										rules: rules.map((current, currentIndex) =>
											currentIndex === index ? replacement : current,
										),
									})
								}
							/>
						</StudioFormCard>
					);
				}}
			</StudioCollectionSelector>
			{rules.length === 0 ? (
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
