import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { Markdown } from "~studio/ui/ui/Markdown";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import { FileQuestion } from "lucide-react";

import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { StudioArtworkSectionHelp } from "~studio/artwork-authoring/ui/StudioArtworkSectionHelp";
import { StudioImageSectionHelp } from "~studio/image-authoring/ui/StudioImageSectionHelp";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { useStudioVisualEditController } from "~studio/resource-authoring/ui/useStudioVisualEditController";
import { Status } from "~studio/ui/ui/Status";
import { StudioVisualTitle } from "~studio/resource-authoring/ui/StudioVisualTitle";
import { StudioVisualDropZone } from "~studio/resource-authoring/ui/StudioVisualDropZone";
import { StudioDraftUnavailableNotice } from "~studio/authoring-session/ui/StudioDraftUnavailableNotice";

export const StudioVisualEdit = ({
	filter,
	query,
	resourceUid,
	type,
}: useStudioVisualEditController.Props) => {
	const studioEntry = useStudioEntry();

	const artwork = type === "artwork";
	const replacementCapability = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(StudioResourceFiles)),
	);
	const controller = useStudioVisualEditController({
		filter,
		query,
		resourceUid,
		type,
	});
	if (!controller.resourceFound && !controller.retainDraft)
		return (
			<StudioSectionPage
				header={
					<StudioSectionNavigation
						leading={
							<StudioHistoryBackButton
								from={studioEntry}
								params={{
									projectId: controller.projectId,
								}}
								search={{
									filter,
									query,
								}}
								to={artwork ? "./artwork" : "./images"}
							/>
						}
						title={
							<StudioSectionTitle
								section={artwork ? "Artwork" : "Image"}
								name={resourceUid}
							/>
						}
					/>
				}
			>
				<Status
					dataUi={artwork ? "StudioArtworkNotFound" : "StudioImageNotFound"}
					description={
						<Markdown>
							{artwork
								? "This Artwork is not present in the project. Return to Artwork and choose an available entry."
								: "This Image is not present in the project. Return to Images and choose an available entry."}
						</Markdown>
					}
					icon={FileQuestion}
					title={artwork ? "Artwork not found" : "Image not found"}
				/>
			</StudioSectionPage>
		);
	return (
		<StudioFormSectionPage
			confirmation={controller.confirmation}
			discardFn={controller.discardFn}
			error={controller.error}
			help={artwork ? StudioArtworkSectionHelp.edit : StudioImageSectionHelp.edit}
			saveEnabled={controller.dirty && controller.canSave}
			saveFn={controller.saveFn}
			saving={controller.saving}
			tabs={undefined}
			title={
				<StudioVisualTitle
					resourceUid={resourceUid}
					section={artwork ? "Artwork" : "Image"}
					title={controller.title}
				/>
			}
			leading={
				<StudioHistoryBackButton
					from={studioEntry}
					to={
						artwork
							? "./artwork/$resourceUid/detail/overview"
							: "./images/$resourceUid/detail/overview"
					}
					params={{
						projectId: controller.projectId,
						resourceUid,
					}}
					search={{
						filter,
						query,
					}}
				/>
			}
		>
			<div
				className="grid w-full min-w-0 gap-6"
				data-ui="StudioVisualEdit"
				ref={controller.formRef}
			>
				<StudioFormSectionDivider title={artwork ? "Edit artwork" : "Edit image"} />
				{controller.missing ? <StudioDraftUnavailableNotice /> : null}
				<StudioTextControl
					name="title"
					error={controller.titleError}
					label="Title"
					onChangeFn={controller.setTitleFn}
					value={controller.title}
				/>
				<StudioValueField
					as="div"
					label="Image"
					description={
						<Markdown>
							{artwork
								? "Choose a square image to replace this Artwork."
								: "Choose a picture to replace this Image. Wide, tall and square pictures are all supported."}
						</Markdown>
					}
				>
					{replacementCapability === undefined ? (
						controller.currentUrl !== undefined && (
							<MediaImage
								src={controller.currentUrl}
								className="max-h-64 object-contain"
								alt=""
							/>
						)
					) : (
						<StudioVisualDropZone
							dataUi={artwork ? "StudioArtworkImageDropZone" : "StudioImageDropZone"}
							currentUrl={controller.currentUrl}
							file={controller.file}
							onFileFn={controller.setFileFn}
						/>
					)}
				</StudioValueField>
			</div>
		</StudioFormSectionPage>
	);
};
