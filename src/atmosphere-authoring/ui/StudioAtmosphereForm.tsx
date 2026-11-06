import { StudioDeleteSection } from "~/authoring-shell/ui/StudioDeleteSection";
import { StudioReferenceRow } from "~/authoring-shell/ui/StudioReferenceRow";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Map as MapIcon } from "lucide-react";
import { useState } from "react";
import { match } from "ts-pattern";
import { AtmosphereHelp } from "~/atmosphere-authoring/ui/AtmosphereHelp";
import { AtmospherePreview } from "~/atmosphere-authoring/ui/AtmospherePreview";
import { AtmosphereTimelineFields } from "~/atmosphere-authoring/ui/AtmosphereTimelineFields";
import { useStudioAtmosphereFormController } from "~/atmosphere-authoring/ui/useStudioAtmosphereFormController";
import { readAtmosphereOutcomeReferencesFn } from "~/atmosphere/fn/readAtmosphereOutcomeReferencesFn";
import { readAtmosphereRuleReferencesFn } from "~/atmosphere/fn/readAtmosphereRuleReferencesFn";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { StudioSectionTitle } from "~/authoring-shell/ui/StudioSectionTitle";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { advanceGameTimeFn } from "~/game-time/fn/advanceGameTimeFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormPanels } from "~/studio-control/ui/StudioFormPanels";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";

const secondsPerGameHour = (60 * SimulationStepMs) / (1000 * advanceGameTimeFn(0));

const sectionOptions = [
	{
		label: "General",
		value: "general",
		shortcut: "g",
	},
	{
		label: "Timeline",
		value: "timeline",
		shortcut: "t",
	},
	{
		label: "Delete",
		value: "delete",
		shortcut: "d",
	},
] as const;

/** Authors the reusable definition while Space references keep their own owner. */
export const StudioAtmosphereForm = createClientOnlyFn(
	(props: useStudioAtmosphereFormController.Props) => {
		const project = useStudioProject();
		const studioEntry = useStudioEntry();
		const navigation = useStudioShellNavigation();
		const controller = useStudioAtmosphereFormController(props);
		const [section, setSectionFn] =
			useState<(typeof sectionOptions)[number]["value"]>("general");
		const lighting = controller.lighting;
		const [previewTime, setPreviewTimeFn] = useState(720);
		const sections = sectionOptions.filter(
			({ value }) => value !== "delete" || !controller.isNew,
		);
		const blockers = project.config.spaces.filter(
			({ atmosphereUid }) => atmosphereUid === controller.atmosphereUid,
		);
		const outcomeBlockers = readAtmosphereOutcomeReferencesFn(
			project.config,
			controller.atmosphereUid,
		);
		const ruleBlockers = readAtmosphereRuleReferencesFn(
			project.config,
			controller.atmosphereUid,
		);
		const blockedCount = blockers.length + outcomeBlockers.length + ruleBlockers.length;
		const disabled = controller.pending || controller.missing || !navigation.enabled;
		return (
			<StudioFormSectionPage
				draft={controller}
				alignment="center"
				layout={section === "timeline" || section === "delete" ? "workspace" : "form"}
				contentMode={section === "timeline" ? "viewport" : "scroll"}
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
							onChangeFn={setSectionFn}
							enabled={!disabled}
							options={sections}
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
								value={lighting}
								onChangeFn={controller.setLightingFn}
								referencedPointUids={
									new Set(ruleBlockers.map(({ pointUid }) => pointUid))
								}
								validationIssues={controller.validationIssues}
							/>
						</StudioFormPanels>
					))
					.with("general", () => (
						<>
							<StudioFormCard>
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
											(lighting.backgroundPeriod ?? 0) * secondsPerGameHour
										}
										min={0}
										max={240 * secondsPerGameHour}
										step={1}
										onChangeFn={(seconds) =>
											controller.setLightingFn({
												...lighting,
												backgroundPeriod: seconds / secondsPerGameHour,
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
							</StudioFormCard>
							<AtmospherePreview
								lighting={lighting}
								time={previewTime}
								onTimeChangeFn={setPreviewTimeFn}
							/>
						</>
					))
					.with("delete", () => (
						<StudioDeleteSection
							dataUi="AtmosphereDeleteSection"
							stateDataUi="AtmosphereDeleteState"
							entity="atmosphere"
							blockedCount={blockedCount}
							description={
								blockedCount === 0
									? "This Atmosphere will be permanently removed from your project."
									: undefined
							}
							confirmation={{
								actionName: `delete atmosphere ${controller.atmosphereUid}`,
								name: props.atmosphere?.title || controller.atmosphereUid,
								disabled,
								pending: controller.pending,
								onConfirmFn: () => void controller.deleteFn(),
							}}
						>
							{blockedCount === 0 ? undefined : (
								<>
									{blockers.map((space) => (
										<StudioReferenceRow
											key={space.uid}
											dataUi="AtmosphereDeleteBlocker"
											title={space.title}
											detail="Assigned Atmosphere"
											leading={<MapIcon className="size-5 text-accent" />}
											link={{
												"data-action": `edit space atmosphere ${space.uid}`,
												from: studioEntry,
												to: "./spaces/$spaceUid/form/$sectionId",
												params: {
													projectId: project.projectId,
													spaceUid: space.uid,
													sectionId: "atmosphere",
												},
											}}
										/>
									))}
									{outcomeBlockers.map((reference) => (
										<StudioReferenceRow
											key={`${reference.ownerKind}:${reference.ownerUid}:${reference.lineUid}:${reference.setIndex}:${reference.rollIndex}:${reference.outcomeIndex}`}
											dataUi="AtmosphereOutcomeDeleteBlocker"
											title={`${reference.ownerTitle} · ${reference.lineTitle}`}
											detail={
												<>
													{reference.setIndex === undefined ? null : (
														<>Set {reference.setIndex + 1} · </>
													)}
													{reference.rollIndex === undefined ? null : (
														<>Roll {reference.rollIndex + 1} · </>
													)}
													Outcome {reference.outcomeIndex + 1}
												</>
											}
										/>
									))}
									{ruleBlockers.map((reference) => {
										const pointTitle = lighting.frames.find(
											({ uid }) => uid === reference.pointUid,
										)?.title;
										const detail = `${reference.ruleSetTitle} · Rule ${reference.ruleIndex + 1}${pointTitle ? ` · ${pointTitle}` : ""}`;
										const key = `${reference.ownerKind}:${reference.ownerUid}:${reference.conditionUid}:${reference.ruleSetUid ?? ""}:${reference.ruleIndex}`;
										const search = {
											ruleSetUid: reference.ruleSetUid,
											conditionUid: reference.conditionUid,
										};
										const item = project.config.itemById.get(
											reference.ownerUid,
										);
										return match(reference.ownerKind)
											.with("item", () => (
												<StudioReferenceRow
													key={key}
													dataUi="AtmosphereRuleDeleteBlocker"
													title={`${reference.ownerTitle} · Conditions`}
													detail={detail}
													leading={
														item === undefined ? undefined : (
															<StudioItemThumbnail
																materialUid={
																	item.artwork.materialUid
																}
																size="sm"
															/>
														)
													}
													link={{
														"data-action": `edit item condition ${reference.ownerUid} ${reference.conditionUid}`,
														from: studioEntry,
														to: "./items/$itemUid/form/$sectionId",
														params: {
															projectId: project.projectId,
															itemUid: reference.ownerUid,
															sectionId: "conditions",
														},
														search,
													}}
												/>
											))
											.with("space", () => (
												<StudioReferenceRow
													key={key}
													dataUi="AtmosphereRuleDeleteBlocker"
													title={`${reference.ownerTitle} · Conditions`}
													detail={detail}
													leading={
														<MapIcon className="size-5 text-accent" />
													}
													link={{
														"data-action": `edit space condition ${reference.ownerUid} ${reference.conditionUid}`,
														from: studioEntry,
														to: "./spaces/$spaceUid/form/$sectionId",
														params: {
															projectId: project.projectId,
															spaceUid: reference.ownerUid,
															sectionId: "conditions",
														},
														search,
													}}
												/>
											))
											.exhaustive();
									})}
								</>
							)}
						</StudioDeleteSection>
					))
					.exhaustive()}
			</StudioFormSectionPage>
		);
	},
);
