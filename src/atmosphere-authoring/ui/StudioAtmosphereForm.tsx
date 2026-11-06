import { createClientOnlyFn } from "@tanstack/react-start";
import { CloudSun, ShieldAlert, ShieldCheck } from "lucide-react";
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
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { advanceGameTimeFn } from "~/game-time/fn/advanceGameTimeFn";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormPanels } from "~/studio-control/ui/StudioFormPanels";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { DangerButton } from "~/ui/ui/DangerButton";
import { Status } from "~/ui/ui/Status";

const secondsPerGameHour = (60 * SimulationStepMs) / (1000 * advanceGameTimeFn(0));

const sectionOptions = [
	{
		label: "Timeline",
		value: "timeline",
		shortcut: "t",
	},
	{
		label: "Preview",
		value: "preview",
		shortcut: "p",
	},
	{
		label: "General",
		value: "general",
		shortcut: "g",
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
		const [section, setSectionFn] = useState<(typeof sectionOptions)[number]["value"]>(
			controller.isNew ? "general" : "timeline",
		);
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
		const isUsed = blockers.length > 0 || outcomeBlockers.length > 0 || ruleBlockers.length > 0;
		const disabled = controller.pending || controller.missing || !navigation.enabled;
		return (
			<StudioFormSectionPage
				draft={controller}
				alignment="center"
				layout={section === "timeline" ? "workspace" : "form"}
				contentMode={
					section === "timeline" || section === "preview" ? "viewport" : "scroll"
				}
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
						Atmosphere <span className="text-muted">·</span>{" "}
						{props.atmosphere?.title ?? "New"}
					</h1>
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
					.with("preview", () => (
						<AtmospherePreview
							lighting={lighting}
							time={previewTime}
							onTimeChangeFn={setPreviewTimeFn}
						/>
					))
					.with("general", () => (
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
									value={(lighting.backgroundPeriod ?? 0) * secondsPerGameHour}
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
								icon={isUsed ? ShieldAlert : ShieldCheck}
								title={
									isUsed
										? "This atmosphere cannot be deleted yet"
										: "This atmosphere can be deleted"
								}
								description={
									isUsed
										? "Remove these references first."
										: "This Atmosphere will be permanently removed from your project."
								}
								action={
									isUsed ? undefined : (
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
							{blockers.map((space) => (
								<ButtonLink
									key={space.uid}
									data-action={`edit space atmosphere ${space.uid}`}
									data-ui="AtmosphereDeleteBlocker"
									from={studioEntry}
									to="./spaces/$spaceUid/form/$sectionId"
									params={{
										projectId: project.projectId,
										spaceUid: space.uid,
										sectionId: "atmosphere",
									}}
									className="ak-list-row ak-list-row-interactive flex justify-start gap-3 p-4"
								>
									<CloudSun className="size-5 text-accent" />
									{space.title}
								</ButtonLink>
							))}
							{outcomeBlockers.map((reference) => (
								<div
									key={`${reference.ownerKind}:${reference.ownerUid}:${reference.lineUid}:${reference.setIndex}:${reference.rollIndex}:${reference.outcomeIndex}`}
									data-ui="AtmosphereOutcomeDeleteBlocker"
									className="ak-list-row p-4"
								>
									{reference.ownerTitle} · {reference.lineTitle} ·{" "}
									{reference.setIndex === undefined ? null : (
										<>Set {reference.setIndex + 1} · </>
									)}
									{reference.rollIndex === undefined ? null : (
										<>Roll {reference.rollIndex + 1} · </>
									)}
									Outcome {reference.outcomeIndex + 1}
								</div>
							))}
							{ruleBlockers.map((reference) => {
								const pointTitle = lighting.frames.find(
									({ uid }) => uid === reference.pointUid,
								)?.title;
								const label = `${reference.ownerTitle} · ${reference.ruleSetTitle} · Rule ${reference.ruleIndex + 1}${pointTitle ? ` · ${pointTitle}` : ""}`;
								const key = `${reference.ownerKind}:${reference.ownerUid}:${reference.conditionUid}:${reference.ruleSetUid ?? ""}:${reference.ruleIndex}`;
								const search = {
									ruleSetUid: reference.ruleSetUid,
									conditionUid: reference.conditionUid,
								};
								return match(reference.ownerKind)
									.with("item", () => (
										<ButtonLink
											key={key}
											data-action={`edit item condition ${reference.ownerUid} ${reference.conditionUid}`}
											data-ui="AtmosphereRuleDeleteBlocker"
											from={studioEntry}
											to="./items/$itemUid/form/$sectionId"
											params={{
												projectId: project.projectId,
												itemUid: reference.ownerUid,
												sectionId: "conditions",
											}}
											search={search}
											className="ak-list-row ak-list-row-interactive flex justify-start gap-3 p-4"
										>
											{label}
										</ButtonLink>
									))
									.with("space", () => (
										<ButtonLink
											key={key}
											data-action={`edit space condition ${reference.ownerUid} ${reference.conditionUid}`}
											data-ui="AtmosphereRuleDeleteBlocker"
											from={studioEntry}
											to="./spaces/$spaceUid/form/$sectionId"
											params={{
												projectId: project.projectId,
												spaceUid: reference.ownerUid,
												sectionId: "conditions",
											}}
											search={search}
											className="ak-list-row ak-list-row-interactive flex justify-start gap-3 p-4"
										>
											{label}
										</ButtonLink>
									))
									.exhaustive();
							})}
						</section>
					))
					.exhaustive()}
			</StudioFormSectionPage>
		);
	},
);
