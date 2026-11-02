import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { GitBranch, ListChecks } from "lucide-react";
import { useMemo } from "react";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { Status } from "~/ui/ui/Status";
import { ItemFormSectionLink } from "~/item-authoring/ui/ItemFormSectionLink";

/** Edits local RuleSet references without creating a second form or draft lifetime. */
export const ConditionFields = ({
	value,
	ownerItem,
	ruleSets,
	validationIssues,
	onChangeFn,
}: {
	readonly value: ConditionSchema.Type;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "counters">;
	readonly ruleSets: readonly RuleSetSchema.Type[];
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (value: ConditionSchema.Type) => void;
}) => {
	const references = value.ruleSets;
	const focusRequest = useFormValidationFocus(value, "ruleSets");
	const options = useMemo(
		() =>
			ruleSets.map((ruleSet) => ({
				id: ruleSet.uid,
				label: ruleSet.title,
				meta: `${ruleSet.rules.length} ${ruleSet.rules.length === 1 ? "Rule" : "Rules"}`,
				terms: [
					ruleSet.title,
					ruleSet.uid,
				],
			})),
		[
			ruleSets,
		],
	);

	return (
		<div
			className="grid min-w-0 gap-4"
			data-ui="ConditionFields"
		>
			<StudioFormCard>
				<StudioTextControl
					name={`condition-${value.uid}-title`}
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
				<RuleSummary
					ownerItem={ownerItem}
					condition={value}
					ruleSets={ruleSets}
				/>
			</StudioFormCard>
			<StudioCollectionSelector
				label="Rule groups"
				dataUi="ConditionRuleSets"
				onMoveFn={(from, to) =>
					onChangeFn({
						...value,
						ruleSets: editStudioCollectionFn(references, {
							type: "move",
							from,
							to,
						}),
					})
				}
				count={references.length}
				navigationCard
				error={readStudioFormValidationErrorFn(validationIssues, "ruleSets")}
				focusRequest={focusRequest}
				itemLabelFn={(index) =>
					`${index + 1}. ${references[index]?.not ? "NOT " : ""}${ruleSets.find(({ uid }) => uid === references[index]?.ruleSetUid)?.title || "Choose a RuleSet"}`
				}
				onAddFn={() =>
					onChangeFn({
						...value,
						ruleSets: [
							...references,
							{
								ruleSetUid: "",
								not: false,
							},
						],
					})
				}
				onDuplicateFn={(index) => {
					const reference = references[index];
					if (reference !== undefined)
						onChangeFn({
							...value,
							ruleSets: [
								...references.slice(0, index + 1),
								{
									...reference,
								},
								...references.slice(index + 1),
							],
						});
				}}
				onRemoveFn={(index) =>
					onChangeFn({
						...value,
						ruleSets: references.filter((_, current) => current !== index),
					})
				}
			>
				{(index) => {
					const reference = references[index];
					if (reference === undefined) return null;
					return (
						<StudioFormCard>
							<StudioFormSectionDivider
								title={`Group ${index + 1}`}
								icon={GitBranch}
								variant="secondary"
							/>
							<StudioSearchCombobox
								label="RuleSet"
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"ruleSets",
									index,
									"ruleSetUid",
								)}
								clearLabel="Clear"
								value={reference.ruleSetUid}
								options={options}
								displaySelectedLabel
								required
								emptyLabel="No RuleSets yet"
								emptyIcon={ListChecks}
								emptyDescription="Create a RuleSet in the RuleSets section, then return here to add it to this group."
								emptyAction={
									<ItemFormSectionLink
										itemUid={ownerItem?.uid}
										sectionId="rulesets"
									>
										Open RuleSets
									</ItemFormSectionLink>
								}
								placeholder="Choose a RuleSet…"
								renderPreviewFn={() => null}
								onChangeFn={(ruleSetUid) =>
									onChangeFn({
										...value,
										ruleSets: references.map((current, currentIndex) =>
											currentIndex === index
												? {
														...current,
														ruleSetUid,
													}
												: current,
										),
									})
								}
							/>
							<StudioChoiceControl
								label="This requirement…"
								value={reference.not ? "not" : "direct"}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"ruleSets",
									index,
									"not",
								)}
								description="Applies to the whole group. The opposite means at least one of its Rules is not met."
								options={[
									{
										value: "direct",
										label: "Must be met",
									},
									{
										value: "not",
										label: "Must not be met",
									},
								]}
								onChangeFn={(polarity) =>
									onChangeFn({
										...value,
										ruleSets: references.map((current, currentIndex) =>
											currentIndex === index
												? {
														...current,
														not: polarity === "not",
													}
												: current,
										),
									})
								}
							/>
						</StudioFormCard>
					);
				}}
			</StudioCollectionSelector>
			{references.length === 0 ? (
				<Status
					icon={GitBranch}
					size="large"
					variant="flat"
					title="Add a rule group"
				/>
			) : null}
		</div>
	);
};
