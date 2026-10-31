import { createClientOnlyFn } from "@tanstack/react-start";
import {
	Clock3,
	Plus,
	ShieldAlert,
	ShieldCheck,
	Sparkles,
	Trash2,
	Workflow,
	X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { match } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { InfluenceHelp } from "~/influence/ui/InfluenceHelp";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useInfluenceFormController } from "~/influence/ui/useInfluenceFormController";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { StudioSecondsControl } from "~/studio-control/ui/StudioSecondsControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ActionMenu } from "~/ui/ui/ActionMenu";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";
import { LineEditLink } from "~/production-authoring/ui/LineEditLink";
import { readLineSectionFn } from "~/item-authoring/fn/readLineSectionFn";

/** Authors one reusable conditional modifier without giving the definition its own runtime state. */
export const InfluenceForm = createClientOnlyFn((props: useInfluenceFormController.Props) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const { draft, consumers } = useInfluenceFormController(props);
	const [section, setSectionFn] = useState<"general" | "delete">("general");
	const modifier = draft.value.modifier;
	const options = useMemo(
		() =>
			project.config.conditions.map((condition) => ({
				id: condition.uid,
				label: condition.title,
				meta: `${condition.ruleSets.length} ${condition.ruleSets.length === 1 ? "alternative" : "alternatives"}`,
				terms: [
					condition.title,
					condition.uid,
				],
			})),
		[
			project.config.conditions,
		],
	);
	const addOptions = useMemo(
		() => [
			{
				id: "duration-multiplier",
				label: "Multiply duration",
				description: "Scale duration by a factor, such as 0.5 for half the time.",
				icon: <X className="size-5" />,
				onSelectFn: () =>
					draft.editFn({
						modifier: {
							type: "duration-multiplier",
							multiplier: 1,
						},
					}),
			},
			{
				id: "duration-adjustment",
				label: "Add time",
				description: "Add or subtract a fixed amount of time.",
				icon: <Clock3 className="size-5" />,
				onSelectFn: () =>
					draft.editFn({
						modifier: {
							type: "duration-adjustment",
							adjustMs: 0,
						},
					}),
			},
		],
		[
			draft.editFn,
		],
	);
	return (
		<StudioFormSectionPage
			draft={draft}
			rootCard={false}
			leading={
				<StudioHistoryBackButton
					from={studioEntry}
					to="./influences"
					params={{
						projectId: project.projectId,
					}}
				/>
			}
			title={
				<h1 className="text-xl font-semibold">
					{props.influence?.title ?? "New Influence"}
				</h1>
			}
			secondaryNavigation={
				<StudioSectionBar help={<StudioPageHelp {...InfluenceHelp[section]} />}>
					<StudioSectionShortcutNavigation
						dataUi="InfluenceSection"
						value={section}
						onChangeFn={setSectionFn}
						enabled={!draft.pending}
						options={
							draft.isNew
								? [
										{
											value: "general",
											label: "General",
											shortcut: "g",
										},
									]
								: [
										{
											value: "general",
											label: "General",
											shortcut: "g",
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
				data-ui="InfluenceForm"
			>
				{section === "delete" ? (
					<StudioFormCard>
						<StudioFormSection title="Delete Influence">
							<Status
								icon={consumers.length > 0 ? ShieldAlert : ShieldCheck}
								size="large"
								variant="flat"
								title={
									consumers.length > 0
										? "This Influence is used"
										: "This Influence can be deleted"
								}
								description={
									consumers.length > 0
										? "Remove its references from these Lines first."
										: "This Influence will be permanently removed from the project."
								}
								action={
									consumers.length > 0 ? undefined : (
										<DangerButton
											data-action={`delete influence ${draft.value.uid}`}
											disabled={draft.pending || draft.missing}
											onClick={() => void draft.deleteFn()}
										>
											Delete
										</DangerButton>
									)
								}
							/>
							{consumers.map(({ item, line }) => (
								<div
									key={line.uid}
									className="ak-list-row flex items-center gap-3 p-4"
								>
									<Workflow className="size-5 shrink-0 text-accent" />
									<LineEditLink
										itemUid={item.uid}
										lineUid={line.uid}
										sectionId={readLineSectionFn(line)}
									>
										{item.title} · {line.title}
									</LineEditLink>
								</div>
							))}
						</StudioFormSection>
					</StudioFormCard>
				) : (
					<>
						<StudioFormCard>
							<StudioTextControl
								name="influence-title"
								label="Name"
								error={readStudioFormValidationErrorFn(
									draft.validationIssues,
									"title",
								)}
								clearLabel="Clear"
								description="A recognizable name for this positive or negative influence."
								value={draft.value.title}
								onChangeFn={(title) =>
									draft.editFn({
										title,
									})
								}
							/>
							<StudioSearchCombobox
								label="Condition"
								error={readStudioFormValidationErrorFn(
									draft.validationIssues,
									"conditionUid",
								)}
								clearLabel="Clear"
								description="Choose when this Influence should apply."
								value={draft.value.conditionUid}
								options={options}
								displaySelectedLabel
								required
								emptyLabel="No Conditions found."
								placeholder="Choose a Condition…"
								renderPreviewFn={() => null}
								onChangeFn={(conditionUid) =>
									draft.editFn({
										conditionUid,
									})
								}
							/>
						</StudioFormCard>
						<StudioFormCard>
							<StudioFormSectionDivider
								title="Change"
								action={
									modifier === undefined ? (
										<ActionMenu
											options={addOptions}
											renderTriggerFn={(menuProps) => (
												<StudioIconButton
													{...menuProps}
													type="button"
													data-action="add influence change"
													title="Add a change"
												>
													<Plus className="size-5" />
												</StudioIconButton>
											)}
										/>
									) : (
										<StudioIconButton
											type="button"
											data-action="remove influence change"
											title="Remove change"
											onClick={() =>
												draft.editFn({
													modifier: undefined,
												})
											}
										>
											<Trash2 className="size-4" />
										</StudioIconButton>
									)
								}
							/>
							{match(modifier)
								.with(undefined, () => (
									<StudioValueField
										as="div"
										label="Change"
										labelVisible={false}
										error={readStudioFormValidationErrorFn(
											draft.validationIssues,
											"modifier",
										)}
									>
										<Status
											dataUi="InfluenceChangeEmpty"
											icon={Sparkles}
											size="large"
											variant="flat"
											title="Add a change"
										/>
									</StudioValueField>
								))
								.with(
									{
										type: "duration-multiplier",
									},
									(current) => (
										<StudioNumberControl
											name="influence-multiplier"
											label="Duration multiplier"
											error={readStudioFormValidationErrorFn(
												draft.validationIssues,
												"modifier",
												"multiplier",
											)}
											clearLabel="Clear"
											description="A positive factor: 0.5 halves duration, 1 leaves it unchanged, and 2 doubles it."
											min={0.001}
											step={0.01}
											value={current.multiplier}
											onChangeFn={(multiplier) =>
												draft.editFn({
													modifier: {
														...current,
														multiplier,
													},
												})
											}
										/>
									),
								)
								.with(
									{
										type: "duration-adjustment",
									},
									(current) => (
										<StudioSecondsControl
											name="influence-adjustment"
											label="Time adjustment (seconds)"
											error={readStudioFormValidationErrorFn(
												draft.validationIssues,
												"modifier",
												"adjustMs",
											)}
											clearLabel="Clear"
											description="A negative value shortens duration; a positive value lengthens it."
											value={current.adjustMs / 1000}
											onChangeFn={(seconds) =>
												draft.editFn({
													modifier: {
														...current,
														adjustMs: Math.round(seconds * 1000),
													},
												})
											}
										/>
									),
								)
								.exhaustive()}
						</StudioFormCard>
					</>
				)}
			</div>
		</StudioFormSectionPage>
	);
});
