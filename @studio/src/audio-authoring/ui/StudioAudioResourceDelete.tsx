import type { z } from "zod";
import { StudioDeleteDialog } from "~studio/authoring-shell/ui/StudioDeleteDialog";
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { Scrollable } from "~/primitive/ui/Scrollable";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";

import { useStudioAudioResourceDeleteController } from "~studio/audio-authoring/ui/useStudioAudioResourceDeleteController";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readGameResourceUsagesFn } from "~studio/game-config-resource/fn/readGameResourceUsagesFn";

import { SfxEventPresentation } from "~studio/sfx-authoring/constant/SfxEventPresentation";
import { DangerButton } from "~/primitive/ui/DangerButton";

export const StudioAudioResourceDelete = ({
	resource,
	type,
}: {
	readonly resource: z.infer<typeof ResourceProjectionSchema>;
	readonly type: "music" | "sfx";
}) => {
	const project = useStudioProject();
	const usages = readGameResourceUsagesFn(project.config).filter(
		(usage) => usage.resourceUid === resource.uid,
	);
	const assigned = usages.length > 0;
	const controller = useStudioAudioResourceDeleteController({
		resourceUid: resource.uid,
		type,
	});
	const usageRows = assigned
		? usages.map((usage) => (
				<StudioReferenceRow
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
				blockedCount={usages.length}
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
			{controller.confirming ? (
				<StudioDeleteDialog
					actionName="audio"
					confirmDataUi="StudioAudioDeleteConfirm"
					confirmLabel={assigned ? "Force delete" : "Delete"}
					dataUi="StudioAudioDeleteDialog"
					error={controller.error}
					force={assigned}
					name={resource.title}
					onCancelFn={controller.cancelFn}
					onConfirmFn={() => void controller.confirmFn()}
					pending={controller.deleting}
					title={assigned ? "Force delete audio?" : "Delete audio?"}
					warning={
						assigned
							? "This permanently deletes the audio and removes its assignments. This cannot be undone."
							: undefined
					}
				>
					{assigned ? (
						<Scrollable className="ak-list mt-3 grid max-h-52">{usageRows}</Scrollable>
					) : null}
				</StudioDeleteDialog>
			) : null}
		</>
	);
};
