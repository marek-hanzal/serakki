import { StudioDeleteDialog } from "~studio/authoring-shell/ui/StudioDeleteDialog";
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

import type { readGameResourceUsagesFn } from "~studio/game-config-resource/fn/readGameResourceUsagesFn";
import { DangerButton } from "~/primitive/ui/DangerButton";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { useStudioArtworkDeleteController } from "~studio/artwork-authoring/ui/useStudioArtworkDeleteController";
import { StudioResourceUsageRow } from "~studio/resource-authoring/ui/StudioResourceUsageRow";

const StudioArtworkDeleteBlockerLink = ({
	blocker,
	project,
}: {
	readonly blocker: readGameResourceUsagesFn.Usage;
	readonly project: ProjectPayloadSchema.Type;
}) => {
	if (blocker.owner === "item") {
		const owner = project.config.itemById.get(blocker.ownerId);
		if (owner !== undefined)
			return (
				<StudioResourceUsageRow
					dataUi="StudioArtworkDeleteBlocker"
					leading={
						<StudioItemThumbnail
							materialUid={owner.artwork.materialUid}
							size="sm"
						/>
					}
					project={project}
					title={`${blocker.ownerLabel || blocker.ownerId} · Artwork`}
					usage={blocker}
				/>
			);
	}
	return (
		<StudioResourceUsageRow
			dataUi="StudioArtworkDeleteBlocker"
			project={project}
			title={blocker.path[0] === "materials" ? undefined : "Project · Artwork"}
			usage={blocker}
		/>
	);
};

interface StudioArtworkDeleteSectionProps extends useStudioArtworkDeleteController.Props {}

/** Explains artwork-delete eligibility and exposes the guarded destructive action. */
export const StudioArtworkDeleteSection = ({
	filter,
	query,
	resourceUid,
}: StudioArtworkDeleteSectionProps) => {
	const controller = useStudioArtworkDeleteController({
		filter,
		query,
		resourceUid,
	});
	const blocked = controller.blockers.length > 0;
	const title =
		controller.project.resources.find((resource) => resource.uid === resourceUid)?.title ??
		String(resourceUid);
	return (
		<>
			<StudioDeleteSection
				entity="artwork"
				dataUi="StudioArtworkDeleteSection"
				stateDataUi="StudioArtworkDeleteState"
				blockersDataUi="StudioArtworkDeleteBlockers"
				blockedCount={controller.blockers.length}
				description={
					blocked ? undefined : "Nothing in the saved project uses this artwork."
				}
				action={
					blocked ? undefined : (
						<DangerButton
							data-action="delete artwork"
							data-ui="StudioArtworkDeleteOpen"
							onClick={controller.openFn}
						>
							Delete
						</DangerButton>
					)
				}
			>
				{blocked
					? controller.blockers.map((blocker) => (
							<StudioArtworkDeleteBlockerLink
								blocker={blocker}
								key={blocker.path.join(".")}
								project={controller.project}
							/>
						))
					: undefined}
			</StudioDeleteSection>
			{controller.confirming ? (
				<StudioDeleteDialog
					actionName="artwork"
					confirmDataUi="StudioArtworkDeleteConfirm"
					dataUi="StudioArtworkDeleteDialog"
					error={controller.error}
					name={title}
					onCancelFn={controller.cancelFn}
					onConfirmFn={() => void controller.confirmFn()}
					pending={controller.deleting}
					title="Delete artwork?"
				/>
			) : null}
		</>
	);
};
