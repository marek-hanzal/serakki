import { match } from "ts-pattern";
import { AtmosphereLightingFields } from "~/atmosphere-authoring/ui/AtmosphereLightingFields";
import { AtmosphereHelp } from "~/atmosphere-authoring/ui/AtmosphereHelp";
import { AtmospherePreviews } from "~/atmosphere-authoring/ui/AtmospherePreviews";
import { createClientOnlyFn } from "@tanstack/react-start";
import { CloudSun, RotateCcw, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { useStudioAtmosphereFormController } from "~/atmosphere-authoring/ui/useStudioAtmosphereFormController";
import { StudioDraftUnavailableNotice } from "~/authoring-session/ui/StudioDraftUnavailableNotice";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { DangerButton } from "~/ui/ui/DangerButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Status } from "~/ui/ui/Status";

const sectionOptions = [
	{
		label: "General",
		value: "general",
		shortcut: "g",
	},
	{
		label: "Timing",
		value: "timing",
		shortcut: "t",
	},
	{
		label: "Color front",
		value: "sweep",
		shortcut: "s",
	},
	{
		label: "Day",
		value: "day",
		shortcut: "y",
	},
	{
		label: "Dawn",
		value: "dawn",
		shortcut: "a",
	},
	{
		label: "Noon",
		value: "noon",
		shortcut: "o",
	},
	{
		label: "Dusk",
		value: "dusk",
		shortcut: "u",
	},
	{
		label: "Night",
		value: "night",
		shortcut: "n",
	},
	{
		label: "Midnight",
		value: "midnight",
		shortcut: "m",
	},
	{
		label: "Fixed",
		value: "fixed",
		shortcut: "f",
	},
	{
		label: "Delete",
		value: "delete",
		shortcut: "d",
	},
] as const;

/** Authors the reusable definition while Template references keep their own owner. */
export const StudioAtmosphereForm = createClientOnlyFn(
	(props: useStudioAtmosphereFormController.Props) => {
		const project = useStudioProject();
		const studioEntry = useStudioEntry();
		const navigation = useStudioShellNavigation();
		const controller = useStudioAtmosphereFormController(props);
		const [selectedSection, setSectionFn] = useState<
			AtmosphereLightingFields.Section | "delete"
		>("general");
		const sections = sectionOptions.filter(({ value }) =>
			match(value)
				.with("fixed", () => controller.lighting.type !== "cycle")
				.with(
					"timing",
					"day",
					"night",
					"dawn",
					"noon",
					"dusk",
					"midnight",
					"sweep",
					() => controller.lighting.type !== "fixed",
				)
				.with("delete", () => !controller.isNew)
				.otherwise(() => true),
		);
		// Canonical project updates may change the mode while another section is selected.
		const section = sections.some(({ value }) => value === selectedSection)
			? selectedSection
			: "general";
		const blockers =
			project.config.templates?.filter(
				({ atmosphereUid }) => atmosphereUid === controller.atmosphereUid,
			) ?? [];
		const disabled = controller.pending || controller.missing || !navigation.enabled;
		const resetTimingFn = () => {
			if (disabled || controller.lighting.type !== "cycle") return;
			controller.setLightingFn({
				...controller.lighting,
				timing: structuredClone(DefaultAtmosphereLighting.timing),
			});
		};
		return (
			<StudioFormSectionPage
				help={AtmosphereHelp}
				confirmation={controller.confirmation}
				leading={
					<StudioHistoryBackButton
						from={studioEntry}
						to="./atmospheres"
						params={{
							projectId: project.projectId,
						}}
					/>
				}
				title={
					<h1 className="text-xl font-semibold">
						{props.atmosphere?.title ?? "New atmosphere"}
					</h1>
				}
				secondaryNavigation={
					<StudioSectionBar
						actions={
							section === "timing" && controller.lighting.type === "cycle" ? (
								<LinkButton
									data-action="reset atmosphere timing"
									data-ui="AtmosphereTimingReset"
									className="inline-flex items-center gap-1.5 whitespace-nowrap"
									disabled={disabled}
									title="Restore default phase start times and durations"
									onClick={resetTimingFn}
								>
									<RotateCcw className="size-4" />
									Reset
								</LinkButton>
							) : undefined
						}
					>
						<StudioSectionShortcutNavigation
							dataUi="AtmosphereSection"
							value={section}
							onChangeFn={setSectionFn}
							enabled={!disabled}
							options={sections}
						/>
					</StudioSectionBar>
				}
				discardFn={async () => controller.discardFn()}
				discardLetterEnabled={controller.isNew}
				saveEnabled={controller.dirty && controller.canSave && !disabled}
				saveFn={controller.saveFn}
				saving={controller.pending}
				error={controller.error}
				notice={controller.missing ? <StudioDraftUnavailableNotice /> : undefined}
				rootCard={false}
			>
				<div
					className="grid gap-4"
					data-ui="StudioAtmosphereForm"
				>
					{controller.lightingError === undefined ? null : (
						<p
							className="text-danger"
							data-ui="AtmosphereLightingError"
						>
							{controller.lightingError}
						</p>
					)}
					{match(section)
						.with("general", () => (
							<StudioFormCard>
								<StudioTextControl
									name="atmosphere-title"
									label="Name"
									description="A name that helps you recognize this mood when choosing an Atmosphere for a Template."
									value={controller.title}
									readOnly={disabled}
									onChangeFn={controller.setTitleFn}
								/>
								<AtmosphereLightingFields
									section="general"
									value={controller.lighting}
									onChangeFn={controller.setLightingFn}
								/>
								<AtmospherePreviews lighting={controller.lighting} />
							</StudioFormCard>
						))
						.with("delete", () => (
							<section
								className="grid gap-3"
								data-ui="AtmosphereDeleteSection"
							>
								<Status
									dataUi="AtmosphereDeleteState"
									size="large"
									variant="flat"
									icon={blockers.length > 0 ? ShieldAlert : ShieldCheck}
									title={
										blockers.length > 0
											? "This atmosphere cannot be deleted yet"
											: "This atmosphere can be deleted"
									}
									description={
										blockers.length > 0
											? "Assign a different Atmosphere to these Templates first."
											: "This Atmosphere will be permanently removed from your project."
									}
									action={
										blockers.length > 0 ? undefined : (
											<DangerButton
												data-action={`delete atmosphere ${controller.atmosphereUid}`}
												disabled={disabled}
												onClick={() => void controller.deleteFn()}
											>
												Delete
											</DangerButton>
										)
									}
								/>
								{blockers.map((template) => (
									<ButtonLink
										key={template.uid}
										data-action={`edit template atmosphere ${template.uid}`}
										data-ui="AtmosphereDeleteBlocker"
										from={studioEntry}
										to="./templates/$templateUid/form/$sectionId"
										params={{
											projectId: project.projectId,
											templateUid: template.uid,
											sectionId: "atmosphere",
										}}
										className="ak-list-row ak-list-row-interactive flex justify-start gap-3 p-4"
									>
										<CloudSun className="size-5 text-accent" />
										{template.title}
									</ButtonLink>
								))}
							</section>
						))
						.otherwise((lightingSection) => (
							<AtmosphereLightingFields
								section={lightingSection}
								value={controller.lighting}
								onChangeFn={controller.setLightingFn}
							/>
						))}
				</div>
			</StudioFormSectionPage>
		);
	},
);
