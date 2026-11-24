import { GameClock } from "~/game-time/constant/GameClock";
import type { z } from "zod";
import { useNavigate } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { match } from "ts-pattern";
import { AtmosphereBackgroundMsPerSecond } from "~studio/atmosphere-authoring/constant/AtmosphereBackgroundMsPerSecond";
import { AtmosphereSectionOptions } from "~studio/atmosphere-authoring/constant/AtmosphereSectionOptions";
import { AtmosphereHelp } from "~studio/atmosphere-authoring/ui/AtmosphereHelp";
import { AtmospherePreview } from "~studio/atmosphere-authoring/ui/AtmospherePreview";
import { AtmosphereTimelineFields } from "~studio/atmosphere-authoring/ui/AtmosphereTimelineFields";
import { StudioAtmosphereDelete } from "~studio/atmosphere-authoring/ui/StudioAtmosphereDelete";
import type { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useRevealEntry } from "~studio/authoring-shell/ui/useRevealEntry";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { StudioFormPanels } from "~studio/studio-control/ui/StudioFormPanels";
import { Fact } from "~studio/studio-control/ui/Fact";
import { FactList } from "~studio/studio-control/ui/FactList";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";

/** Inspects the saved Atmosphere and opens its draft from the current section and open phase. */
export const StudioAtmosphereDetail = ({
	atmosphere,
	section,
}: {
	readonly atmosphere: z.infer<typeof AtmosphereSchema>;
	readonly section: (typeof AtmosphereSectionOptions)[number]["value"];
}) => {
	const { projectId } = useStudioProject();
	const navigation = useStudioShellNavigation();
	const navigate = useNavigate();
	const { canActFn } = useStudioFormNavigation({
		projectId,
		identity: JSON.stringify([
			"atmosphere-detail",
			atmosphere.uid,
		]),
	});
	const editActionRef = useStudioEditShortcut();
	const [previewTime, setPreviewTimeFn] = useState(12 * GameClock.HourMs);
	const { revealedUid, revealCount } = useRevealEntry();
	// A reveal opens only the timeline mount it arrives for; a section change without a phase retires it.
	const [retiredRevealCount, setRetiredRevealCountFn] = useState(0);
	const revealedPhaseUid = revealCount === retiredRevealCount ? undefined : revealedUid;
	const [openPhaseUid, setOpenPhaseUidFn] = useState<number>();
	const params = {
		projectId,
		atmosphereUid: atmosphere.uid,
	};
	const { lighting } = atmosphere;
	const openSectionFn = (
		section: (typeof AtmosphereSectionOptions)[number]["value"],
		phaseUid?: number,
	) => {
		if (!canActFn()) return;
		if (phaseUid === undefined) setRetiredRevealCountFn(revealCount);
		void navigate({
			to: "/studio/$projectId/atmospheres/$atmosphereUid/detail",
			params,
			search: {
				section,
				entryUid: phaseUid,
			},
			replace: true,
		});
	};
	return (
		<StudioSectionPage
			contentMode={section === "general" ? "scroll" : "viewport"}
			fillContent={section !== "general"}
			contentClassName={section === "general" ? "mx-auto w-3/4" : "p-3"}
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							to="/studio/$projectId/atmospheres"
							params={{
								projectId,
							}}
						/>
					}
					title={
						<StudioSectionTitle
							section="Atmosphere"
							name={atmosphere.title}
						/>
					}
					action={
						section === "delete" ? undefined : (
							<PrimaryButtonLink
								data-action="edit atmosphere"
								to="/studio/$projectId/atmospheres/$atmosphereUid/form"
								params={params}
								search={{
									section,
									phaseUid: section === "timeline" ? openPhaseUid : undefined,
								}}
								ref={editActionRef}
								onClick={(event) => {
									if (!canActFn()) event.preventDefault();
								}}
								className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
							>
								<Pencil className="size-4" />
								Edit
							</PrimaryButtonLink>
						)
					}
				/>
			}
			secondaryNavigation={
				<StudioSectionBar help={<StudioPageHelp {...AtmosphereHelp} />}>
					<StudioSectionShortcutNavigation
						dataUi="AtmosphereSection"
						value={section}
						onChangeFn={openSectionFn}
						enabled={navigation.enabled}
						options={AtmosphereSectionOptions}
					/>
				</StudioSectionBar>
			}
		>
			{match(section)
				.with("general", () => (
					<div
						className="grid gap-4"
						data-ui="AtmosphereGeneralDetail"
					>
						<StudioRootCard>
							<FactList columns={3}>
								<Fact
									label="Name"
									value={atmosphere.title}
								/>
								<Fact
									label="Background period (seconds)"
									value={
										(lighting.backgroundPeriodMs ?? 0) /
										AtmosphereBackgroundMsPerSecond
									}
								/>
								<Fact
									label="Shadow capacity"
									value={lighting.shadowCapacity}
								/>
							</FactList>
						</StudioRootCard>
						<AtmospherePreview
							lighting={lighting}
							time={previewTime}
							onTimeChangeFn={setPreviewTimeFn}
							onPhaseOpenFn={(uid) => openSectionFn("timeline", uid)}
						/>
					</div>
				))
				.with("timeline", () => (
					<StudioFormPanels title="Timeline">
						<AtmosphereTimelineFields
							key={revealCount}
							value={lighting}
							initialPhaseUid={revealedPhaseUid}
							onPhaseSelectFn={setOpenPhaseUidFn}
						/>
					</StudioFormPanels>
				))
				.with("delete", () => <StudioAtmosphereDelete atmosphere={atmosphere} />)
				.exhaustive()}
		</StudioSectionPage>
	);
};
