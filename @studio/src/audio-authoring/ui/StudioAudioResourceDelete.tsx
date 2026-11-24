import type { z } from "zod";
import { StudioDeleteDialog } from "~studio/authoring-shell/ui/StudioDeleteDialog";
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { StudioListRow } from "~studio/authoring-shell/ui/StudioListRow";
import { Scrollable } from "~/primitive/ui/Scrollable";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";

import { useStudioResourceDeleteController } from "~studio/resource-authoring/ui/useStudioResourceDeleteController";

import { SfxEventPresentation } from "~studio/sfx-authoring/constant/SfxEventPresentation";
import { DangerButton } from "~/primitive/ui/DangerButton";

export const StudioAudioResourceDelete = ({
	resource,
	type,
}: {
	readonly resource: z.infer<typeof ResourceProjectionSchema>;
	readonly type: "music" | "sfx";
}) => {
	const controller = useStudioResourceDeleteController({
		resourceUid: resource.uid,
		type,
	});
	const assigned = controller.usages.length > 0;
	const usageRows = assigned
		? controller.usages.map((usage) => (
				<StudioListRow
					key={usage.path.join(".")}
					title={usage.ownerLabel}
					detail={
						SfxEventPresentation.find(({ event }) => event === usage.roleLabel)
							?.label ?? usage.roleLabel
					}
				/>
			))
		: undefined;
	return (
		<>
			<StudioDeleteSection
				entity={type === "music" ? "track" : "sound effect"}
				dataUi="StudioAudioResourceDelete"
				stateDataUi="StudioAudioDeleteState"
				blockedCount={controller.usages.length}
				title={assigned ? "This audio is still in use" : undefined}
				description={
					assigned
						? "Force delete also removes the assignments below."
						: "Nothing in the saved project uses this audio."
				}
				action={
					<DangerButton
						data-action={assigned ? "force delete audio" : "delete audio"}
						data-ui="StudioAudioDeleteOpen"
						onClick={controller.openFn}
					>
						{assigned ? "Force delete…" : "Delete"}
					</DangerButton>
				}
			>
				{usageRows}
			</StudioDeleteSection>
			{controller.confirming === null ? null : (
				<StudioDeleteDialog
					actionName="audio"
					confirmDataUi="StudioAudioDeleteConfirm"
					confirmLabel={controller.confirming === "force" ? "Force delete" : "Delete"}
					dataUi="StudioAudioDeleteDialog"
					error={controller.error}
					force={controller.confirming === "force"}
					name={resource.title}
					onCancelFn={controller.cancelFn}
					onConfirmFn={() => void controller.confirmFn()}
					pending={controller.deleting}
					refusal={controller.refusal}
					title={
						controller.confirming === "force" ? "Force delete audio?" : "Delete audio?"
					}
					warning={
						controller.confirming === "force"
							? "This permanently deletes the audio and removes its assignments. This cannot be undone."
							: undefined
					}
				>
					{assigned ? (
						<Scrollable className="ak-list mt-3 grid max-h-52">{usageRows}</Scrollable>
					) : null}
				</StudioDeleteDialog>
			)}
		</>
	);
};
