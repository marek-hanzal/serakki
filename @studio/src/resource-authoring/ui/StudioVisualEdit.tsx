import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { Markdown } from "~/primitive/ui/Markdown";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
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
import { useStudioResourceEditController } from "~studio/resource-authoring/ui/useStudioResourceEditController";
import { Status } from "~/primitive/ui/Status";
import { StudioVisualTitle } from "~studio/resource-authoring/ui/StudioVisualTitle";
import { StudioVisualDropZone } from "~studio/resource-authoring/ui/StudioVisualDropZone";
import { StudioDraftUnavailableNotice } from "~studio/authoring-session/ui/StudioDraftUnavailableNotice";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";

export namespace StudioVisualEdit {
	export interface Props extends useStudioResourceEditController.Props<"artwork" | "image"> {
		/** Catalogue search the back links keep. */
		readonly filter: ArtworkCollectionFilterSchema.Type | ImageCatalogFilterSchema.Type;
		readonly query: string;
	}
}

export const StudioVisualEdit = ({ filter, query, resourceUid, type }: StudioVisualEdit.Props) => {
	const artwork = type === "artwork";
	const { projectId } = useStudioProject();
	const currentUrl = useResourceUrl(resourceUid);
	const replacementCapability = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(StudioResourceFiles)),
	);
	const controller = useStudioResourceEditController({
		resourceUid,
		type,
	});
	if (controller.missing && !controller.retainDraft)
		return (
			<StudioSectionPage
				header={
					<StudioSectionNavigation
						leading={
							<StudioHistoryBackButton
								params={{
									projectId,
								}}
								search={{
									filter,
									query,
								}}
								to={
									artwork
										? "/studio/$projectId/artwork"
										: "/studio/$projectId/images"
								}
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
					to={
						artwork
							? "/studio/$projectId/artwork/$resourceUid/detail/overview"
							: "/studio/$projectId/images/$resourceUid/detail/overview"
					}
					params={{
						projectId,
						resourceUid,
					}}
					search={{
						filter,
						query,
					}}
				/>
			}
		>
			<section
				className="grid w-full min-w-0 gap-6"
				data-ui="StudioVisualEdit"
				ref={controller.formRef}
			>
				<FormSectionDivider title={artwork ? "Edit artwork" : "Edit image"} />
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
						currentUrl !== undefined && (
							<MediaImage
								src={currentUrl}
								className="max-h-64 object-contain"
								alt=""
							/>
						)
					) : (
						<StudioVisualDropZone
							dataUi={artwork ? "StudioArtworkImageDropZone" : "StudioImageDropZone"}
							currentUrl={currentUrl}
							file={controller.replacement.file}
							onFileFn={controller.replacement.setFileFn}
						/>
					)}
				</StudioValueField>
			</section>
		</StudioFormSectionPage>
	);
};
