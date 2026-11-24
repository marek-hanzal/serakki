import { FileQuestion } from "lucide-react";
import { Markdown } from "~/primitive/ui/Markdown";
import { Status } from "~/primitive/ui/Status";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";

/** The page an Artwork or Image visit shows when its resource is not in the project. */
export const StudioVisualNotFound = ({
	filter,
	resourceUid,
	type,
}: {
	readonly filter: ArtworkCollectionFilterSchema.Type | ImageCatalogFilterSchema.Type;
	readonly resourceUid: number;
	readonly type: "artwork" | "image";
}) => {
	const { projectId } = useStudioProject();
	const artwork = type === "artwork";
	return (
		<StudioSectionPage
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							to={
								artwork ? "/studio/$projectId/artwork" : "/studio/$projectId/images"
							}
							params={{
								projectId,
							}}
							search={{
								filter,
							}}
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
};
