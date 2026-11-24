import { GameClock } from "~/game-time/constant/GameClock";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { match } from "ts-pattern";
import { readAtmosphereDeleteBlockersFn } from "~studio/atmosphere-authoring/fn/readAtmosphereDeleteBlockersFn";
import { MaxBackgroundPeriodMs } from "~/atmosphere/constant/MaxBackgroundPeriodMs";
import { AtmosphereBackgroundMsPerSecond } from "~studio/atmosphere-authoring/constant/AtmosphereBackgroundMsPerSecond";
import { AtmosphereSectionOptions } from "~studio/atmosphere-authoring/constant/AtmosphereSectionOptions";
import { AtmosphereHelp } from "~studio/atmosphere-authoring/ui/AtmosphereHelp";
import { AtmospherePreview } from "~studio/atmosphere-authoring/ui/AtmospherePreview";
import { AtmosphereTimelineFields } from "~studio/atmosphere-authoring/ui/AtmosphereTimelineFields";
import { useStudioAtmosphereFormController } from "~studio/atmosphere-authoring/ui/useStudioAtmosphereFormController";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioFormPanels } from "~studio/studio-control/ui/StudioFormPanels";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";

const editSections = AtmosphereSectionOptions.filter((option) => option.value !== "delete");

/** Edits one retained Atmosphere draft across its General and Timeline routes. */
export const StudioAtmosphereForm = createClientOnlyFn(
	(props: useStudioAtmosphereFormController.Props) => {
		const project = useStudioProject();
		const navigation = useStudioShellNavigation();
		const controller = useStudioAtmosphereFormController(props);
		const { lighting, section, phaseUid, openPhaseUid, openSectionFn } = controller;
		const [previewTime, setPreviewTimeFn] = useState(12 * GameClock.HourMs);
		// Removing every saved phase in one walker pass leaves each referenced phase as a blocker key.
		const referencedPhaseUids = useMemo(
			() =>
				new Set(
					readAtmosphereDeleteBlockersFn(
						project.config,
						new Set(
							project.config.atmospheres
								.find(({ uid }) => uid === controller.atmosphereUid)
								?.lighting.phases.map(({ uid }) => uid),
						),
					).keys(),
				),
			[
				project.config,
				controller.atmosphereUid,
			],
		);
		const disabled = controller.pending || controller.missing || !navigation.enabled;
		return (
			<StudioFormSectionPage
				draft={controller}
				alignment="center"
				layout={section === "timeline" ? "workspace" : "form"}
				contentMode={section === "general" ? "scroll" : "viewport"}
				leading={
					controller.isNew ? (
						<StudioHistoryBackButton
							to="/studio/$projectId/atmospheres"
							params={{
								projectId: project.projectId,
							}}
						/>
					) : (
						<StudioHistoryBackButton
							to="/studio/$projectId/atmospheres/$atmosphereUid/detail"
							params={{
								projectId: project.projectId,
								atmosphereUid: controller.atmosphereUid,
							}}
							search={{
								section,
								entryUid: section === "timeline" ? openPhaseUid : undefined,
							}}
						/>
					)
				}
				title={
					<StudioSectionTitle
						section="Atmosphere"
						name={props.atmosphere?.title ?? "New"}
					/>
				}
				secondaryNavigation={
					<StudioSectionBar help={<StudioPageHelp {...AtmosphereHelp} />}>
						<StudioSectionShortcutNavigation
							dataUi="AtmosphereSection"
							value={section}
							onChangeFn={openSectionFn}
							enabled={!disabled}
							options={editSections}
						/>
					</StudioSectionBar>
				}
				rootCard={false}
			>
				{controller.lightingError === undefined ? null : (
					<p className="text-sm text-danger">{controller.lightingError}</p>
				)}
				{match(section)
					.with("timeline", () => (
						<StudioFormPanels title="Timeline">
							<AtmosphereTimelineFields
								key={phaseUid}
								value={lighting}
								initialPhaseUid={phaseUid}
								onPhaseSelectFn={controller.selectPhaseFn}
								onChangeFn={controller.setLightingFn}
								referencedPhaseUids={referencedPhaseUids}
								validationIssues={controller.validationIssues}
								submission={controller.submission}
							/>
						</StudioFormPanels>
					))
					.with("general", () => (
						<>
							<StudioRootCard dataUi="StudioFormCard">
								<div className="grid gap-4">
									<StudioTextControl
										label="Name"
										required
										value={controller.title}
										error={controller.titleError}
										onChangeFn={controller.setTitleFn}
									/>
									<StudioNumberControl
										label="Background period (seconds)"
										description="Seconds per horizontal Material repeat at normal playback speed. Smaller values move faster and 0 stops automatic drift. Pause stops drift and Speed up accelerates it. Camera parallax remains active."
										value={
											(lighting.backgroundPeriodMs ?? 0) /
											AtmosphereBackgroundMsPerSecond
										}
										min={0}
										max={
											MaxBackgroundPeriodMs / AtmosphereBackgroundMsPerSecond
										}
										step={1}
										onChangeFn={(seconds) =>
											controller.setLightingFn({
												...lighting,
												backgroundPeriodMs: Math.round(
													seconds * AtmosphereBackgroundMsPerSecond,
												),
											})
										}
									/>
									<StudioNumberControl
										label="Shadow capacity"
										description="How much competing light is needed to fill local shadows. Raise this to keep shadows visible under more ambient or overlapping lamps. Lower it to let nearby lamps fill shadows sooner. Directional shadows affect ambient light."
										value={lighting.shadowCapacity}
										min={0.05}
										max={64}
										step={0.05}
										onChangeFn={(shadowCapacity) =>
											controller.setLightingFn({
												...lighting,
												shadowCapacity,
											})
										}
									/>
								</div>
							</StudioRootCard>
							<AtmospherePreview
								lighting={lighting}
								time={previewTime}
								onTimeChangeFn={setPreviewTimeFn}
								onPhaseOpenFn={(phaseUid) => openSectionFn("timeline", phaseUid)}
							/>
						</>
					))
					.exhaustive()}
			</StudioFormSectionPage>
		);
	},
);
