import { useNavigate } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import { useState } from "react";
import { match } from "ts-pattern";
import { AtmosphereBackgroundSecondsPerGameHour } from "~/atmosphere-authoring/constant/AtmosphereBackgroundSecondsPerGameHour";
import { AtmosphereSectionOptions } from "~/atmosphere-authoring/constant/AtmosphereSectionOptions";
import { AtmosphereHelp } from "~/atmosphere-authoring/ui/AtmosphereHelp";
import { AtmospherePreview } from "~/atmosphere-authoring/ui/AtmospherePreview";
import { AtmosphereTimelineFields } from "~/atmosphere-authoring/ui/AtmosphereTimelineFields";
import { StudioAtmosphereDelete } from "~/atmosphere-authoring/ui/StudioAtmosphereDelete";
import type { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { StudioSectionTitle } from "~/authoring-shell/ui/StudioSectionTitle";
import { useStudioEditShortcut } from "~/authoring-shell/ui/useStudioEditShortcut";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { StudioFormPanels } from "~/studio-control/ui/StudioFormPanels";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";

/** Inspects the saved Atmosphere and opens its draft from the current section. */
export const StudioAtmosphereDetail = ({
	atmosphere,
	section,
	phaseUid,
}: {
	readonly atmosphere: AtmosphereSchema.Type;
	readonly section: (typeof AtmosphereSectionOptions)[number]["value"];
	readonly phaseUid?: string;
}) => {
	const { projectId } = useStudioProject();
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();
	const navigate = useNavigate({
		from: studioEntry,
	});
	const { canActFn } = useStudioFormNavigation({
		projectId,
		identity: JSON.stringify([
			"atmosphere-detail",
			atmosphere.uid,
		]),
	});
	const editActionRef = useStudioEditShortcut();
	const [previewTime, setPreviewTimeFn] = useState(720);
	const [selected, setSelectedFn] = useState<{
		readonly seed?: string;
		readonly uid?: string;
	}>();
	const selectedUid =
		selected !== undefined && selected.seed === phaseUid ? selected.uid : phaseUid;
	const params = {
		projectId,
		atmosphereUid: atmosphere.uid,
	};
	const { lighting } = atmosphere;
	const openSectionFn = (
		section: (typeof AtmosphereSectionOptions)[number]["value"],
		phaseUid?: string,
	) => {
		if (!canActFn()) return;
		setSelectedFn(undefined);
		void navigate({
			to: "./atmospheres/$atmosphereUid/detail",
			params,
			search: {
				section,
				phaseUid,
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
							from={studioEntry}
							to="./atmospheres"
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
								from={studioEntry}
								to="./atmospheres/$atmosphereUid/form"
								params={params}
								search={{
									section,
									phaseUid: section === "timeline" ? selectedUid : undefined,
								}}
								ref={editActionRef}
								onClick={(event) => {
									if (!canActFn()) event.preventDefault();
								}}
								className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
							>
								<Pencil className="size-4" />
								<ShortcutLabel
									label="Edit"
									shortcut="e"
								/>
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
										(lighting.backgroundPeriod ?? 0) *
										AtmosphereBackgroundSecondsPerGameHour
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
							key={phaseUid}
							value={lighting}
							initialPhaseUid={phaseUid}
							onPhaseSelectFn={(uid) =>
								setSelectedFn({
									seed: phaseUid,
									uid,
								})
							}
						/>
					</StudioFormPanels>
				))
				.with("delete", () => <StudioAtmosphereDelete atmosphere={atmosphere} />)
				.exhaustive()}
		</StudioSectionPage>
	);
};
