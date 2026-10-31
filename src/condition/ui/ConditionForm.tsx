import { createClientOnlyFn } from "@tanstack/react-start";
import { ArrowDown, ArrowUp, GitBranch, ShieldAlert, ShieldCheck, Workflow } from "lucide-react";
import { match } from "ts-pattern";
import { useMemo, useState } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { ConditionHelp } from "~/condition/ui/ConditionHelp";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useConditionFormController } from "~/condition/ui/useConditionFormController";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import type { useStudioCollectionSelectorController } from "~/studio-control/ui/useStudioCollectionSelectorController";
import { RuleSummary } from "~/rule/ui/RuleSummary";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";
import { readConditionUsesFn } from "~/condition/fn/readConditionUsesFn";
import { LineEditLink } from "~/production-authoring/ui/LineEditLink";
import { readLineSectionFn } from "~/item-authoring/fn/readLineSectionFn";

/** A named Condition is a flat OR of exact RuleSet references, each with its own inversion. */
export const ConditionForm = createClientOnlyFn((props: useConditionFormController.Props) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const draft = useConditionFormController(props);
	const [section, setSectionFn] = useState<"alternatives" | "delete">("alternatives");
	const references = draft.value.ruleSets;
	const [focusRequest, setFocusRequestFn] =
		useState<useStudioCollectionSelectorController.FocusRequest>();
	const consumers = useMemo(
		() => readConditionUsesFn(draft.value.uid, project.config),
		[
			draft.value.uid,
			project.config,
		],
	);
	const options = useMemo(
		() =>
			project.config.ruleSets.map((ruleSet) => ({
				id: ruleSet.uid,
				label: ruleSet.title,
				meta: `${ruleSet.rules.length} ${ruleSet.rules.length === 1 ? "Rule" : "Rules"}`,
				terms: [
					ruleSet.title,
					ruleSet.uid,
				],
			})),
		[
			project.config.ruleSets,
		],
	);
	const moveReferenceFn = (from: number, to: number) => {
		if (to < 0 || to >= references.length) return;
		const next = [
			...references,
		];
		const [reference] = next.splice(from, 1);
		if (reference === undefined) return;
		next.splice(to, 0, reference);
		draft.editFn({
			ruleSets: next,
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
					to="./conditions"
					params={{
						projectId: project.projectId,
					}}
				/>
			}
			title={
				<h1 className="text-xl font-semibold">
					{props.condition?.title ?? "New Condition"}
				</h1>
			}
			secondaryNavigation={
				<StudioSectionBar help={<StudioPageHelp {...ConditionHelp[section]} />}>
					<StudioSectionShortcutNavigation
						dataUi="ConditionSection"
						value={section}
						onChangeFn={setSectionFn}
						enabled={!draft.pending}
						options={
							draft.isNew
								? [
										{
											value: "alternatives",
											label: "Alternatives",
											shortcut: "a",
										},
									]
								: [
										{
											value: "alternatives",
											label: "Alternatives",
											shortcut: "a",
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
				data-ui="ConditionForm"
			>
				{section === "delete" ? (
					<StudioFormCard>
						<StudioFormSection title="Delete Condition">
							<Status
								icon={consumers.length > 0 ? ShieldAlert : ShieldCheck}
								size="large"
								variant="flat"
								title={
									consumers.length > 0
										? "This Condition is used"
										: "This Condition can be deleted"
								}
								description={
									consumers.length > 0
										? "Remove its references from these Lines or Influences first."
										: "This Condition will be permanently removed from the project."
								}
								action={
									consumers.length > 0 ? undefined : (
										<DangerButton
											data-action={`delete condition ${draft.value.uid}`}
											disabled={draft.pending || draft.missing}
											onClick={() => void draft.deleteFn()}
										>
											Delete
										</DangerButton>
									)
								}
							/>
							{consumers.map((consumer) =>
								match(consumer)
									.with(
										{
											type: "line",
										},
										({ item, line, fields }) => (
											<div
												key={`line:${line.uid}`}
												className="ak-list-row flex items-center gap-3 p-4"
											>
												<Workflow className="size-5 shrink-0 text-accent" />
												<div className="grid min-w-0 gap-1">
													<LineEditLink
														itemUid={item.uid}
														lineUid={line.uid}
														sectionId={readLineSectionFn(line)}
													>
														{item.title} · {line.title}
													</LineEditLink>
													<span className="text-sm text-muted">
														{fields
															.map(
																(field) =>
																	field[0].toUpperCase() +
																	field.slice(1),
															)
															.join(", ")}
													</span>
												</div>
											</div>
										),
									)
									.with(
										{
											type: "influence",
										},
										({ influence }) => (
											<ButtonLink
												key={`influence:${influence.uid}`}
												data-action={`open influence ${influence.uid}`}
												from={studioEntry}
												to="./influences/$influenceUid/detail"
												params={{
													projectId: project.projectId,
													influenceUid: influence.uid,
												}}
												className="ak-list-row ak-list-row-interactive flex justify-start gap-3 p-4"
											>
												<GitBranch className="size-5 text-accent" />
												{influence.title}
											</ButtonLink>
										),
									)
									.exhaustive(),
							)}
						</StudioFormSection>
					</StudioFormCard>
				) : (
					<>
						<StudioFormCard>
							<StudioTextControl
								name="condition-title"
								label="Name"
								error={readStudioFormValidationErrorFn(
									draft.validationIssues,
									"title",
								)}
								clearLabel="Clear"
								description="Name the requirement, such as Enough light or Ready to cook."
								value={draft.value.title}
								onChangeFn={(title) =>
									draft.editFn({
										title,
									})
								}
							/>
						</StudioFormCard>
						<RuleSummary condition={draft.value} />
						<StudioCollectionSelector
							label="RuleSet alternatives"
							error={readStudioFormValidationErrorFn(
								draft.validationIssues,
								"ruleSets",
							)}
							focusRequest={focusRequest}
							dataUi="ConditionRuleSets"
							count={references.length}
							itemLabelFn={(index) => {
								const reference = references[index];
								const title =
									project.config.ruleSets.find(
										({ uid }) => uid === reference?.ruleSetUid,
									)?.title ?? "Choose a RuleSet";
								return `${index + 1}. ${reference?.not ? "NOT " : ""}${title}`;
							}}
							onAddFn={() =>
								draft.editFn({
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
									draft.editFn({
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
								draft.editFn({
									ruleSets: references.filter((_, current) => current !== index),
								})
							}
							navigationCard
						>
							{(index) => {
								const reference = references[index];
								if (reference === undefined) return null;
								return (
									<StudioFormCard>
										<StudioFormSectionDivider
											title={`Alternative ${index + 1}`}
											variant="secondary"
											action={
												<div className="flex gap-1">
													<StudioIconButton
														data-action={`move alternative ${index + 1} up`}
														title="Move up"
														disabled={index === 0}
														onClick={() =>
															moveReferenceFn(index, index - 1)
														}
													>
														<ArrowUp className="size-4" />
													</StudioIconButton>
													<StudioIconButton
														data-action={`move alternative ${index + 1} down`}
														title="Move down"
														disabled={index === references.length - 1}
														onClick={() =>
															moveReferenceFn(index, index + 1)
														}
													>
														<ArrowDown className="size-4" />
													</StudioIconButton>
												</div>
											}
										/>
										<StudioSearchCombobox
											label="RuleSet"
											error={readStudioFormValidationErrorFn(
												draft.validationIssues,
												"ruleSets",
												index,
												"ruleSetUid",
											)}
											clearLabel="Clear"
											value={reference.ruleSetUid}
											options={options}
											displaySelectedLabel
											required
											emptyLabel="No RuleSets found."
											placeholder="Choose a RuleSet…"
											renderPreviewFn={() => null}
											onChangeFn={(ruleSetUid) =>
												draft.editFn({
													ruleSets: references.map(
														(current, currentIndex) =>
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
											error={readStudioFormValidationErrorFn(
												draft.validationIssues,
												"ruleSets",
												index,
												"not",
											)}
											description="Applies to the whole group. The opposite means at least one of its Rules is not met."
											value={reference.not ? "not" : "direct"}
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
												draft.editFn({
													ruleSets: references.map(
														(current, currentIndex) =>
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
								title="Add an alternative"
							/>
						) : null}
					</>
				)}
			</div>
		</StudioFormSectionPage>
	);
});
