import type { z } from "zod";
import type { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { readAtmosphereDeleteBlockersFn } from "~studio/atmosphere-authoring/fn/readAtmosphereDeleteBlockersFn";
import { useStudioAtmosphereDraftController } from "~studio/atmosphere-authoring/ui/useStudioAtmosphereDraftController";
import { StudioDraftConflictDialog } from "~studio/authoring-session/ui/StudioDraftConflictDialog";
import { StudioFormError } from "~studio/authoring-session/ui/StudioFormError";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { DiagnosticLocationRow } from "~studio/game-config-diagnostic/ui/DiagnosticLocationRow";

export const StudioAtmosphereDelete = ({
	atmosphere,
}: {
	readonly atmosphere: z.infer<typeof AtmosphereSchema>;
}) => {
	const project = useStudioProject();
	const navigation = useStudioShellNavigation();
	const controller = useStudioAtmosphereDraftController({
		atmosphereUid: atmosphere.uid,
		atmosphere,
		deleting: true,
	});
	const blockers =
		readAtmosphereDeleteBlockersFn(
			project.config,
			new Set([
				controller.atmosphereUid,
			]),
		).get(controller.atmosphereUid) ?? [];
	const disabled = controller.pending || controller.missing || !navigation.enabled;
	return (
		<>
			<StudioDraftConflictDialog confirmation={controller.confirmation} />
			<StudioFormError error={controller.error} />
			<StudioDeleteSection
				dataUi="AtmosphereDeleteSection"
				stateDataUi="AtmosphereDeleteState"
				entity="atmosphere"
				blockedCount={blockers.length}
				description={
					blockers.length === 0
						? "This Atmosphere will be permanently removed from your project."
						: undefined
				}
				confirmation={{
					actionName: `delete atmosphere ${controller.atmosphereUid}`,
					name: atmosphere.title || String(controller.atmosphereUid),
					disabled,
					pending: controller.pending,
					onConfirmFn: () => void controller.deleteFn(),
				}}
			>
				{blockers.length === 0
					? undefined
					: blockers.map((blocker) => (
							<DiagnosticLocationRow
								dataUi="AtmosphereDeleteBlocker"
								diagnostic={blocker}
								key={blocker.path.join(".")}
							/>
						))}
			</StudioDeleteSection>
		</>
	);
};
