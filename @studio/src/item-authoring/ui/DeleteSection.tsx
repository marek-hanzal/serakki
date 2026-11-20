import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Map as MapIcon } from "lucide-react";
import type { readDeleteBlockersFn } from "~studio/item-authoring/fn/readDeleteBlockersFn";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { DangerButton } from "~/primitive/ui/DangerButton";
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { DeleteDialog } from "~studio/item-authoring/ui/DeleteDialog";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { useDeleteController } from "~studio/item-authoring/ui/useDeleteController";
import { ProjectSections } from "~studio/project-authoring/constant/ProjectSections";
import { readProjectSectionForPathFn } from "~studio/project-authoring/fn/readProjectSectionForPathFn";

const DeleteBlockerLink = ({
	blocker,
	project,
}: {
	readonly blocker: readDeleteBlockersFn.Blocker;
	readonly project: ProjectPayloadSchema.Type;
}) => {
	const studioEntry = useStudioEntry();

	const owner =
		blocker.path[0] === "items" && typeof blocker.path[1] === "string"
			? project.config.itemById.get(Number(blocker.path[1]))
			: undefined;
	if (owner !== undefined)
		return (
			<StudioReferenceRow
				title={`${owner.title || owner.uid} · Delete`}
				detail={blocker.message}
				leading={
					<StudioItemThumbnail
						materialUid={owner.artwork.materialUid}
						size="sm"
					/>
				}
				link={{
					"data-action": `open item ${owner.uid}`,
					from: studioEntry,
					to: "./items/$itemUid/detail/$sectionId",
					params: {
						itemUid: owner.uid,
						projectId: project.projectId,
						sectionId: "delete",
					},
				}}
			/>
		);

	const space =
		blocker.path[0] === "spaces" && typeof blocker.path[1] === "number"
			? project.config.spaces?.[blocker.path[1]]
			: undefined;
	if (space !== undefined)
		return (
			<StudioReferenceRow
				title={space.title}
				detail={blocker.message}
				leading={<MapIcon className="size-5 text-accent" />}
				link={{
					"data-action": `open space ${space.uid}`,
					from: studioEntry,
					to: "./spaces/$spaceUid/detail/$sectionId",
					params: {
						projectId: project.projectId,
						spaceUid: space.uid,
						sectionId: "general",
					},
				}}
			/>
		);
	const sectionId = readProjectSectionForPathFn(blocker.path);
	const section = ProjectSections.find((candidate) => candidate.id === sectionId);
	return (
		<StudioReferenceRow
			title={`Project · ${section?.label ?? "Settings"}`}
			detail={blocker.message}
			link={{
				"data-action": `edit project ${sectionId}`,
				from: studioEntry,
				to: "./project/form/$sectionId",
				params: {
					projectId: project.projectId,
					sectionId,
				},
			}}
		/>
	);
};

interface DeleteSectionProps extends useDeleteController.Props {}

/** Explains item-delete eligibility and exposes the guarded destructive action. */
export const DeleteSection = ({ item }: DeleteSectionProps) => {
	const controller = useDeleteController({
		item,
	});
	const blocked = controller.blockers.length > 0;
	const blockedDescription =
		controller.forceImpact === undefined
			? "References inside Rules must be removed before this Item can be deleted. Force delete is unavailable."
			: undefined;
	return (
		<>
			<StudioDeleteSection
				entity="item"
				dataUi="StudioItemDeleteSection"
				stateDataUi="StudioItemDeleteState"
				blockersDataUi="StudioItemDeleteBlockers"
				blockedCount={controller.blockers.length}
				description={
					blocked
						? blockedDescription
						: "Nothing in the saved project uses this item. It can be deleted without changing anything else."
				}
				action={
					blocked ? (
						<DangerButton
							data-action="force delete item"
							data-ui="StudioItemForceDeleteOpen"
							disabled={controller.forceImpact === undefined}
							onClick={() => controller.openFn(true)}
						>
							Force delete…
						</DangerButton>
					) : (
						<DangerButton
							data-action="delete item"
							data-ui="StudioItemDeleteOpen"
							onClick={() => controller.openFn(false)}
						>
							Delete
						</DangerButton>
					)
				}
			>
				{blocked
					? controller.blockers.map((blocker, index) => (
							<DeleteBlockerLink
								blocker={blocker}
								key={`${blocker.path.join(".")}:${index}`}
								project={controller.project}
							/>
						))
					: undefined}
			</StudioDeleteSection>
			{controller.confirming === null || controller.forceImpact === undefined ? null : (
				<DeleteDialog
					error={controller.error}
					force={controller.confirming === "force"}
					impact={controller.forceImpact}
					item={item}
					pending={controller.deleting}
					project={controller.project}
					onCancelFn={controller.cancelFn}
					onConfirmFn={() => void controller.confirmFn()}
				/>
			)}
		</>
	);
};
