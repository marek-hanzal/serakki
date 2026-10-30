import { createClientOnlyFn } from "@tanstack/react-start";
import { ArrowUpRight, GitBranch, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { InfluenceHelp } from "~/influence/ui/InfluenceHelp";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useInfluenceFormController } from "~/influence/ui/useInfluenceFormController";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";
import { StudioSecondsControl } from "~/studio-control/ui/StudioSecondsControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";

/** Authors one reusable conditional modifier without giving the definition its own runtime state. */
export const InfluenceForm = createClientOnlyFn((props: useInfluenceFormController.Props) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const draft = useInfluenceFormController(props);
	const [section, setSectionFn] = useState<"general" | "delete">("general");
	const modifier = draft.value.modifier;
	const selectedCondition = project.config.conditions.find(
		({ uid }) => uid === draft.value.conditionUid,
	);
	const options = useMemo(
		() =>
			project.config.conditions.map((condition) => ({
				id: condition.uid,
				label: condition.title,
				meta: `${condition.ruleSets.length} alternatives · OR`,
				terms: [
					condition.title,
					condition.uid,
				],
			})),
		[
			project.config.conditions,
		],
	);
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
								icon={ShieldCheck}
								size="large"
								variant="flat"
								title="Delete this Influence"
								description="This Influence will be permanently removed from the project."
								action={
									<DangerButton
										data-action={`delete influence ${draft.value.uid}`}
										disabled={draft.pending || draft.missing}
										onClick={() => void draft.deleteFn()}
									>
										Delete
									</DangerButton>
								}
							/>
						</StudioFormSection>
					</StudioFormCard>
				) : (
					<>
						<StudioFormCard>
							<StudioTextControl
								name="influence-title"
								label="Name"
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
							{selectedCondition === undefined ? (
								<ButtonLink
									data-action="open conditions"
									from={studioEntry}
									to="./conditions"
									params={{
										projectId: project.projectId,
									}}
									className="justify-start gap-2"
								>
									<GitBranch className="size-4" />
									Browse Conditions
								</ButtonLink>
							) : (
								<ButtonLink
									data-action={`open condition ${selectedCondition.uid}`}
									from={studioEntry}
									to="./conditions/$conditionUid/detail"
									params={{
										projectId: project.projectId,
										conditionUid: selectedCondition.uid,
									}}
									className="justify-start gap-2"
								>
									<ArrowUpRight className="size-4" />
									Open {selectedCondition.title}
								</ButtonLink>
							)}
						</StudioFormCard>
						{validationError === undefined ? null : (
							<p
								className="text-sm text-danger"
								data-ui="InfluenceValidationError"
							>
								{validationError}
							</p>
						)}
						<StudioFormCard>
							<StudioFormSectionDivider title="Duration" />
							<StudioChoiceControl
								label="Operation"
								value={modifier.type}
								options={[
									{
										value: "duration-multiplier",
										label: "Multiply",
									},
									{
										value: "duration-adjustment",
										label: "Add time",
									},
								]}
								onChangeFn={(type) =>
									draft.editFn({
										modifier:
											type === "duration-multiplier"
												? {
														type,
														multiplier: 1,
													}
												: {
														type,
														adjustMs: 0,
													},
									})
								}
							/>
							{modifier.type === "duration-multiplier" ? (
								<>
									<StudioNumberControl
										name="influence-multiplier"
										label="Duration multiplier"
										description="A positive factor: 0.5 halves duration, 1 leaves it unchanged, and 2 doubles it."
										min={0.001}
										step={0.01}
										value={modifier.multiplier}
										onChangeFn={(multiplier) =>
											draft.editFn({
												modifier: {
													...modifier,
													multiplier,
												},
											})
										}
									/>
									<p className="text-sm leading-6 text-muted">
										Active multipliers are multiplied together before signed
										time adjustments are added.
									</p>
								</>
							) : (
								<>
									<StudioSecondsControl
										name="influence-adjustment"
										label="Time adjustment (seconds)"
										description="A negative value shortens duration; a positive value lengthens it."
										value={modifier.adjustMs / 1000}
										onChangeFn={(seconds) =>
											draft.editFn({
												modifier: {
													...modifier,
													adjustMs: Math.round(seconds * 1000),
												},
											})
										}
									/>
									<p className="text-sm leading-6 text-muted">
										Signed adjustments are added after multipliers. The
										resulting production duration cannot fall below zero.
									</p>
								</>
							)}
						</StudioFormCard>
					</>
				)}
			</div>
		</StudioFormSectionPage>
	);
});
