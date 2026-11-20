import type { z } from "zod";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { FileQuestion } from "lucide-react";

import { useStudioResourceMetadataEditController } from "~studio/resource-authoring/ui/useStudioResourceMetadataEditController";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { Status } from "~/primitive/ui/Status";
import { StudioDraftUnavailableNotice } from "~studio/authoring-session/ui/StudioDraftUnavailableNotice";

export const StudioAudioResourceEdit = ({
	resource,
	type,
}: {
	readonly resource: z.infer<typeof ResourceProjectionSchema>;
	readonly type: "music" | "sfx";
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const controller = useStudioResourceMetadataEditController({
		resource,
		type,
	});
	if (controller.missing && !controller.retainDraft)
		return (
			<StudioSectionPage
				header={
					<StudioSectionNavigation
						leading={
							<StudioHistoryBackButton
								from={studioEntry}
								to={type === "music" ? "./music" : "./sfx"}
								params={{
									projectId: project.projectId,
								}}
							/>
						}
						title={
							<StudioSectionTitle
								section={type === "music" ? "Track" : "SFX"}
								name={resource.uid}
							/>
						}
					/>
				}
			>
				<Status
					dataUi="StudioAudioResourceNotFound"
					icon={FileQuestion}
					title="Audio not found"
				/>
			</StudioSectionPage>
		);
	return (
		<StudioFormSectionPage
			confirmation={controller.confirmation}
			discardFn={controller.discardFn}
			error={controller.error}
			saveEnabled={controller.dirty && controller.canSave}
			saveFn={controller.saveFn}
			saving={controller.saving}
			title={
				<StudioSectionTitle
					section={type === "music" ? "Track" : "SFX"}
					name={resource.title}
				/>
			}
			leading={
				<StudioHistoryBackButton
					from={studioEntry}
					to={
						type === "music"
							? "./music/$resourceUid/$sectionId"
							: "./sfx/$resourceUid/$sectionId"
					}
					params={{
						projectId: project.projectId,
						resourceUid: resource.uid,
						sectionId: "view",
					}}
				/>
			}
		>
			<section
				data-ui="StudioAudioResourceEdit"
				className="grid w-full min-w-0 gap-6"
			>
				<FormSectionDivider title={type === "music" ? "Edit track" : "Edit SFX"} />
				{controller.missing ? <StudioDraftUnavailableNotice /> : null}
				<StudioTextControl
					name="title"
					label="Name"
					value={controller.title}
					onChangeFn={controller.setTitleFn}
					error={controller.titleError}
				/>
			</section>
		</StudioFormSectionPage>
	);
};
