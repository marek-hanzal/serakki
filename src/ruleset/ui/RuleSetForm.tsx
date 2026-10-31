import { createClientOnlyFn } from "@tanstack/react-start";
import { ArrowDown, ArrowUp, ListChecks, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { RuleSetHelp } from "~/ruleset/ui/RuleSetHelp";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { RuleFields, readRuleAddOptionsFn, readRuleLabelFn } from "~/rule/ui/RuleFields";
import { useRuleSetFormController } from "~/ruleset/ui/useRuleSetFormController";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import type { useStudioCollectionSelectorController } from "~/studio-control/ui/useStudioCollectionSelectorController";
import { readRuleSentenceFn } from "~/rule/ui/RuleSummary";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";

/** A named AND group owns its anonymous Rules and the order used to choose their hints. */
export const RuleSetForm = createClientOnlyFn((props: useRuleSetFormController.Props) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const draft = useRuleSetFormController(props);
	const [section, setSectionFn] = useState<"rules" | "delete">("rules");
	const rules = draft.value.rules;
	const ruleSentences = rules.map((rule) => readRuleSentenceFn(rule, project.config));
	const [focusRequest, setFocusRequestFn] =
		useState<useStudioCollectionSelectorController.FocusRequest>();
	const consumers = project.config.conditions.filter((condition) =>
		condition.ruleSets.some(({ ruleSetUid }) => ruleSetUid === draft.value.uid),
	);
	const moveRuleFn = (from: number, to: number) => {
		if (to < 0 || to >= rules.length) return;
		const next = [
			...rules,
		];
		const [rule] = next.splice(from, 1);
		if (rule === undefined) return;
		next.splice(to, 0, rule);
		draft.editFn({
			rules: next,
		});
		setFocusRequestFn((current) => ({
			index: to,
			attempt: (current?.attempt ?? 0) + 1,
		}));
	};
	return (
		<StudioFormSectionPage
			draft={draft}
			rootCard={false}
			leading={
				<StudioHistoryBackButton
					from={studioEntry}
					to="./rulesets"
					params={{
						projectId: project.projectId,
					}}
				/>
			}
			title={
				<h1 className="text-xl font-semibold">{props.ruleSet?.title ?? "New RuleSet"}</h1>
			}
			secondaryNavigation={
				<StudioSectionBar help={<StudioPageHelp {...RuleSetHelp[section]} />}>
					<StudioSectionShortcutNavigation
						dataUi="RuleSetSection"
						value={section}
						onChangeFn={setSectionFn}
						enabled={!draft.pending}
						options={
							draft.isNew
								? [
										{
											value: "rules",
											label: "Rules",
											shortcut: "r",
										},
									]
								: [
										{
											value: "rules",
											label: "Rules",
											shortcut: "r",
										},
										{
											value: "delete",
											label: "Delete",
											shortcut: "d",
										},
									]
						}
					/>
				</StudioSectionBar>
			}
		>
			<div
				className="grid gap-4"
				data-ui="RuleSetForm"
			>
				{section === "delete" ? (
					<StudioFormCard>
						<StudioFormSection title="Delete RuleSet">
							<Status
								icon={consumers.length > 0 ? ShieldAlert : ShieldCheck}
								size="large"
								variant="flat"
								title={
									consumers.length > 0
										? "This RuleSet is used by Conditions"
										: "This RuleSet can be deleted"
								}
								description={
									consumers.length > 0
										? "Remove its references from these Conditions first."
										: "This RuleSet and its Rules will be permanently removed from the project."
								}
								action={
									consumers.length > 0 ? undefined : (
										<DangerButton
											data-action={`delete ruleset ${draft.value.uid}`}
											disabled={draft.pending || draft.missing}
											onClick={() => void draft.deleteFn()}
										>
											Delete
										</DangerButton>
									)
								}
							/>
							{consumers.map((condition) => (
								<ButtonLink
									key={condition.uid}
									data-action={`open condition ${condition.uid}`}
									from={studioEntry}
									to="./conditions/$conditionUid/detail"
									params={{
										projectId: project.projectId,
										conditionUid: condition.uid,
									}}
									className="ak-list-row ak-list-row-interactive flex justify-start gap-3 p-4"
								>
									<ListChecks className="size-5 text-accent" />
									{condition.title}
								</ButtonLink>
							))}
						</StudioFormSection>
					</StudioFormCard>
				) : (
					<>
						<StudioFormCard>
							<StudioTextControl
								name="ruleset-title"
								label="Name"
								error={readStudioFormValidationErrorFn(
									draft.validationIssues,
									"title",
								)}
								clearLabel="Clear"
								description="Choose a name you will recognize when building Conditions."
								value={draft.value.title}
								onChangeFn={(title) =>
									draft.editFn({
										title,
									})
								}
							/>
						</StudioFormCard>
						<StudioCollectionSelector
							label="Rules"
							error={readStudioFormValidationErrorFn(draft.validationIssues, "rules")}
							focusRequest={focusRequest}
							dataUi="RuleSetRules"
							count={rules.length}
							itemLabelFn={(index) => `Rule ${index + 1}`}
							itemMetaFn={(index) => ruleSentences[index]?.text}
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
									<span className="text-sm font-semibold text-foreground">
										{label}
									</span>
									<p className="text-xs leading-6 text-muted [overflow-wrap:anywhere]">
										{ruleSentences[index]?.content}
									</p>
								</div>
							)}
							addOptions={readRuleAddOptionsFn((rule) =>
								draft.editFn({
									rules: [
										...rules,
										rule,
									],
								}),
							)}
							onDuplicateFn={(index) => {
								const rule = rules[index];
								if (rule !== undefined)
									draft.editFn({
										rules: [
											...rules.slice(0, index + 1),
											structuredClone(rule),
											...rules.slice(index + 1),
										],
									});
							}}
							onRemoveFn={(index) =>
								draft.editFn({
									rules: rules.filter((_, current) => current !== index),
								})
							}
							navigationCard
						>
							{(index) => {
								const rule = rules[index];
								if (rule === undefined) return null;
								return (
									<StudioFormCard>
										<StudioFormSectionDivider
											title={`Rule ${index + 1} — ${readRuleLabelFn(rule)}`}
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
											value={rule}
											validationIssues={readStudioFormValidationIssuesFn(
												draft.validationIssues,
												[
													"rules",
													index,
												],
											)}
											onChangeFn={(replacement) =>
												draft.editFn({
													rules: rules.map((current, currentIndex) =>
														currentIndex === index
															? replacement
															: current,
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
					</>
				)}
			</div>
		</StudioFormSectionPage>
	);
});
