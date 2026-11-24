import { StudioDeleteDialog } from "~studio/authoring-shell/ui/StudioDeleteDialog";
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

import type { readGameResourceUsagesFn } from "~studio/game-config-resource/fn/readGameResourceUsagesFn";
import { DangerButton } from "~/primitive/ui/DangerButton";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { StudioResourceUsageRow } from "~studio/resource-authoring/ui/StudioResourceUsageRow";
import { useStudioResourceDeleteController } from "~studio/resource-authoring/ui/useStudioResourceDeleteController";

const StudioVisualDeleteBlocker = ({
	blocker,
	label,
	project,
}: {
	readonly blocker: readGameResourceUsagesFn.Usage;
	readonly label: "Artwork" | "Image";
	readonly project: ProjectPayloadSchema.Type;
}) => {
	if (blocker.owner === "item") {
		const owner = project.config.itemById.get(blocker.ownerId);
		if (owner !== undefined)
			return (
				<StudioResourceUsageRow
					dataUi={`Studio${label}DeleteBlocker`}
					leading={
						<StudioItemThumbnail
							materialUid={owner.artwork.materialUid}
							size="sm"
						/>
					}
					project={project}
					title={`${blocker.ownerLabel || blocker.ownerId} · ${label}`}
					usage={blocker}
				/>
			);
	}
	return (
		<StudioResourceUsageRow
			dataUi={`Studio${label}DeleteBlocker`}
			project={project}
			title={blocker.path[0] === "materials" ? undefined : `Project · ${label}`}
			usage={blocker}
		/>
	);
};

/** Explains Artwork or Image delete eligibility and exposes the guarded destructive action. */
export const StudioVisualDeleteSection = ({
	resourceUid,
	type,
}: useStudioResourceDeleteController.Props & {
	readonly type: "artwork" | "image";
}) => {
	const project = useStudioProject();
	const controller = useStudioResourceDeleteController({
		resourceUid,
		type,
	});
	const label = type === "artwork" ? "Artwork" : "Image";
	const blocked = controller.usages.length > 0;
	const title =
		project.resources.find((resource) => resource.uid === resourceUid)?.title ??
		String(resourceUid);
	return (
		<>
			<StudioDeleteSection
				entity={type}
				dataUi={`Studio${label}DeleteSection`}
				stateDataUi={`Studio${label}DeleteState`}
				blockersDataUi={`Studio${label}DeleteBlockers`}
				blockedCount={controller.usages.length}
				description={
					blocked ? undefined : `Nothing in the saved project uses this ${type}.`
				}
				action={
					blocked ? undefined : (
						<DangerButton
							data-action={`delete ${type}`}
							data-ui={`Studio${label}DeleteOpen`}
							onClick={controller.openFn}
						>
							Delete
						</DangerButton>
					)
				}
			>
				{blocked
					? controller.usages.map((blocker) => (
							<StudioVisualDeleteBlocker
								blocker={blocker}
								key={blocker.path.join(".")}
								label={label}
								project={project}
							/>
						))
					: undefined}
			</StudioDeleteSection>
			{controller.confirming === null ? null : (
				<StudioDeleteDialog
					actionName={type}
					confirmDataUi={`Studio${label}DeleteConfirm`}
					dataUi={`Studio${label}DeleteDialog`}
					error={controller.error}
					name={title}
					onCancelFn={controller.cancelFn}
					onConfirmFn={() => void controller.confirmFn()}
					pending={controller.deleting}
					refusal={controller.refusal}
					title={`Delete ${type}?`}
				/>
			)}
		</>
	);
};
