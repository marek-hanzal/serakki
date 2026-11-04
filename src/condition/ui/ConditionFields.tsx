import { useContext } from "react";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";
import { Effect } from "effect";
import { GitBranch } from "lucide-react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { RuleSetFields } from "~/ruleset/ui/RuleSetFields";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { Status } from "~/ui/ui/Status";

/** The Condition owns its groups in the same revision-pinned Item or Space draft. */
export const ConditionFields = ({
	value,
	ownerItem,
	ruleSetUid,
	validationIssues,
	onChangeFn,
}: {
	readonly value: ConditionSchema.Type;
	readonly ownerItem?: Pick<ItemSchema.Type, "uid" | "title" | "counters">;
	readonly ruleSetUid?: string;
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (value: ConditionSchema.Type) => void;
}) => {
	const panels = useContext(StudioFormPanelsContext);
	const groups = value.ruleSets;
	const focusRequest = useFormValidationFocus(value, "ruleSets");
	const freshUidFn = () =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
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
				/>
			</StudioFormCard>
			<StudioCollectionSelector
				panel={
					panels === undefined
						? undefined
						: {
								title: "Rule groups",
								entryTitle: "Rule group",
								openLabel: "View rule groups",
								openAction: "open condition rule groups",
								createLabel: "Create rule group",
								icon: GitBranch,
								initialOpen: ruleSetUid !== undefined,
							}
				}
				key={`${value.uid}:${ruleSetUid ?? ""}`}
				initialSelectedIndex={Math.max(
					0,
					groups.findIndex(({ uid }) => uid === ruleSetUid),
				)}
				label="Rule groups"
				dataUi="ConditionRuleSets"
				navigationCard
				count={groups.length}
				focusRequest={focusRequest}
				error={readStudioFormValidationErrorFn(validationIssues, "ruleSets")}
				itemLabelFn={(index) =>
					`${index + 1}. ${groups[index]?.not ? "NOT " : ""}${groups[index]?.title || `Group ${index + 1}`}`
				}
				itemSearchTermsFn={(index) => [
					groups[index]?.uid ?? "",
				]}
				onMoveFn={(from, to) =>
					onChangeFn({
						...value,
						ruleSets: editStudioCollectionFn(groups, {
							type: "move",
							from,
							to,
						}),
					})
				}
				onAddFn={() =>
					onChangeFn({
						...value,
						ruleSets: [
							...groups,
							{
								uid: freshUidFn(),
								title: "",
								not: false,
								rules: [],
							},
						],
					})
				}
				onDuplicateFn={(index) => {
					const group = groups[index];
					if (group !== undefined)
						onChangeFn({
							...value,
							ruleSets: [
								...groups.slice(0, index + 1),
								{
									...structuredClone(group),
									uid: freshUidFn(),
								},
								...groups.slice(index + 1),
							],
						});
				}}
				onRemoveFn={(index) =>
					onChangeFn({
						...value,
						ruleSets: groups.filter((_, current) => current !== index),
					})
				}
			>
				{(index) => {
					const group = groups[index];
					if (group === undefined) return null;
					return (
						<RuleSetFields
							ownerItem={ownerItem}
							value={group}
							validationIssues={readStudioFormValidationIssuesFn(validationIssues, [
								"ruleSets",
								index,
							])}
							onChangeFn={(replacement) =>
								onChangeFn({
									...value,
									ruleSets: groups.map((current, currentIndex) =>
										currentIndex === index ? replacement : current,
									),
								})
							}
						/>
					);
				}}
			</StudioCollectionSelector>
			{panels === undefined && groups.length === 0 ? (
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
