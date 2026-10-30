import { createClientOnlyFn } from "@tanstack/react-start";
import {
	ArrowDown,
	ArrowUp,
	ArrowUpRight,
	GitBranch,
	ListChecks,
	ShieldAlert,
	ShieldCheck,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { ConditionHelp } from "~/condition/ui/ConditionHelp";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useConditionFormController } from "~/condition/ui/useConditionFormController";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import type { useStudioCollectionSelectorController } from "~/studio-control/ui/useStudioCollectionSelectorController";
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

/** A named Condition is a flat OR of exact RuleSet references, each with its own inversion. */
export const ConditionForm = createClientOnlyFn((props: useConditionFormController.Props) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const draft = useConditionFormController(props);
	const [section, setSectionFn] = useState<"alternatives" | "delete">("alternatives");
	const references = draft.value.ruleSets;
	const [focusRequest, setFocusRequestFn] =
		useState<useStudioCollectionSelectorController.FocusRequest>();
	const consumers = project.config.influences.filter(
		({ conditionUid }) => conditionUid === draft.value.uid,
	);
	const options = useMemo(
		() =>
			project.config.ruleSets.map((ruleSet) => ({
				id: ruleSet.uid,
				label: ruleSet.title,
				meta: `${ruleSet.rules.length} Rules · AND`,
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
	const validationError =
		draft.dirty && !draft.validation.success
			? draft.validation.error.issues[0]?.message
			: undefined;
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
										? "This Condition is used by Influences"
										: "This Condition can be deleted"
								}
								description={
									consumers.length > 0
										? "Assign a different Condition to these Influences first."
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
							{consumers.map((influence) => (
								<ButtonLink
									key={influence.uid}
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
							))}
						</StudioFormSection>
					</StudioFormCard>
				) : (
					<>
						<StudioFormCard>
							<StudioTextControl
								name="condition-title"
								label="Name"
								description="Name the requirement, such as Enough light or Ready to cook."
								value={draft.value.title}
								onChangeFn={(title) =>
									draft.editFn({
										title,
									})
								}
							/>
							<div
								className="rounded-lg border border-line bg-surface-raised p-4"
								data-ui="ConditionExplanation"
							>
								<p className="mb-2 text-sm font-semibold">
									At least one alternative must pass
								</p>
								<p className="text-sm leading-6 text-muted">
									{references.length === 0
										? "Add a RuleSet to define the first alternative."
										: references
												.map((reference) => {
													const title =
														project.config.ruleSets.find(
															({ uid }) =>
																uid === reference.ruleSetUid,
														)?.title ?? "Choose a RuleSet";
													return reference.not
														? `“${title}” does not pass`
														: `“${title}” passes`;
												})
												.join(" OR ") + "."}
								</p>
							</div>
						</StudioFormCard>
						{validationError === undefined ? null : (
							<p
								className="text-sm text-danger"
								data-ui="ConditionValidationError"
							>
								{validationError}
							</p>
						)}
						<StudioCollectionSelector
							label="RuleSet alternatives"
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
								const selected = project.config.ruleSets.find(
									({ uid }) => uid === reference.ruleSetUid,
								);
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
											label="Result"
											description="Require this whole group to fail instead of pass."
											value={reference.not ? "not" : "direct"}
											options={[
												{
													value: "direct",
													label: "Use result",
												},
												{
													value: "not",
													label: "NOT result",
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
										{selected === undefined ? (
											<ButtonLink
												data-action="open rulesets"
												from={studioEntry}
												to="./rulesets"
												params={{
													projectId: project.projectId,
												}}
												className="justify-start gap-2"
											>
												<ListChecks className="size-4" />
												Browse RuleSets
											</ButtonLink>
										) : (
											<div className="grid gap-3 border-t border-line pt-4">
												<p className="text-sm text-muted">
													All {selected.rules.length} Rules inside this
													RuleSet are combined with AND, then used
													directly or inverted.
												</p>
												<ButtonLink
													data-action={`open ruleset ${selected.uid}`}
													from={studioEntry}
													to="./rulesets/$ruleSetUid/detail"
													params={{
														projectId: project.projectId,
														ruleSetUid: selected.uid,
													}}
													className="justify-start gap-2"
												>
													<ArrowUpRight className="size-4" />
													Open {selected.title}
												</ButtonLink>
											</div>
										)}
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
								description="A saved Condition needs at least one RuleSet."
							/>
						) : null}
					</>
				)}
			</div>
		</StudioFormSectionPage>
	);
});
