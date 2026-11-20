import { StudioDeleteDialog } from "~studio/authoring-shell/ui/StudioDeleteDialog";
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";

import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import { useStudioImageDeleteController } from "~studio/image-authoring/ui/useStudioImageDeleteController";
import { StudioResourceUsageRow } from "~studio/resource-authoring/ui/StudioResourceUsageRow";
import { DangerButton } from "~/primitive/ui/DangerButton";

/** Mirrors Artwork's guarded Delete tab for canonical Image resources. */
export const StudioImageDeleteSection = ({
	filter,
	query,
	resourceUid,
}: {
	readonly filter: ImageCatalogFilterSchema.Type;
	readonly query: string;
	readonly resourceUid: number;
}) => {
	const controller = useStudioImageDeleteController({
		filter,
		query,
		resourceUid,
	});
	const blocked = controller.blockers.length > 0;
	const title =
		controller.project.resources.find((resource) => resource.uid === resourceUid)?.title ??
		resourceUid;
	return (
		<>
			<StudioDeleteSection
				entity="image"
				dataUi="StudioImageDeleteSection"
				stateDataUi="StudioImageDeleteState"
				blockersDataUi="StudioImageDeleteBlockers"
				blockedCount={controller.blockers.length}
				description={blocked ? undefined : "Nothing in the saved project uses this image."}
				action={
					blocked ? undefined : (
						<DangerButton
							data-action="delete image"
							data-ui="StudioImageDeleteOpen"
							onClick={controller.openFn}
						>
							Delete
						</DangerButton>
					)
				}
			>
				{blocked
					? controller.blockers.map((blocker) => (
							<StudioResourceUsageRow
								dataUi="StudioImageDeleteBlocker"
								key={blocker.path.join(".")}
								project={controller.project}
								title="Project · Image"
								usage={blocker}
							/>
						))
					: undefined}
			</StudioDeleteSection>
			{controller.confirming ? (
				<StudioDeleteDialog
					actionName="image"
					confirmDataUi="StudioImageDeleteConfirm"
					dataUi="StudioImageDeleteDialog"
					error={controller.error}
					name={String(title)}
					onCancelFn={controller.cancelFn}
					onConfirmFn={() => void controller.confirmFn()}
					pending={controller.deleting}
					title="Delete image?"
				/>
			) : null}
		</>
	);
};
