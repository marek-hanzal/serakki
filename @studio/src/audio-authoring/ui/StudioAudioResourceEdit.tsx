import type { z } from "zod";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { FileQuestion } from "lucide-react";

import { useStudioResourceEditController } from "~studio/resource-authoring/ui/useStudioResourceEditController";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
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
	const project = useStudioProject();
	const controller = useStudioResourceEditController({
		resourceUid: resource.uid,
		type,
	});
	if (controller.missing && !controller.retainDraft)
		return (
			<StudioSectionPage
				header={
					<StudioSectionNavigation
						leading={
							<StudioHistoryBackButton
								to={"/studio/$projectId/audio/$audioType"}
								params={{
									projectId: project.projectId,
									audioType: type,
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
					to={"/studio/$projectId/audio/$audioType/$resourceUid/$sectionId"}
					params={{
						projectId: project.projectId,
						audioType: type,
						resourceUid: resource.uid,
						sectionId: "view",
					}}
				/>
			}
		>
			<section
				data-ui="StudioAudioResourceEdit"
				className="grid w-full min-w-0 gap-6"
				ref={controller.formRef}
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
