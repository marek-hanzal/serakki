import type { z } from "zod";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { Image as ImageIcon } from "lucide-react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";

import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { ArtworkCardLink } from "~studio/studio-control/ui/ArtworkCardLink";

export const StudioVisualCard = ({
	filter,
	query,
	resource,
	unused,
	type,
}: {
	readonly filter: ArtworkCollectionFilterSchema.Type | ImageCatalogFilterSchema.Type;
	readonly type: "artwork" | "image";
	readonly query: string;
	readonly resource: z.infer<typeof ResourceProjectionSchema>;
	readonly unused: boolean;
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const url = useResourceUrl(resource.uid);
	return (
		<ArtworkCardLink
			data-action={`open ${type} ${resource.uid}`}
			from={studioEntry}
			to={
				type === "artwork"
					? "./artwork/$resourceUid/detail/overview"
					: "./images/$resourceUid/detail/overview"
			}
			params={{
				projectId: project.projectId,
				resourceUid: resource.uid,
			}}
			search={{
				filter,
				query,
			}}
			preload="intent"
			className="data-[ui-unused=true]:bg-accent/10 data-[ui-unused=true]:hover:bg-accent/15"
			{...readDataUiFn({
				dataUi: type === "artwork" ? "StudioArtworkCard" : "StudioImageCard",
				state: {
					unused,
				},
			})}
			label={resource.title}
			cornerEnd={
				unused ? (
					<span
						className="rounded-full border border-accent/35 bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent"
						data-ui={
							type === "artwork" ? "StudioArtworkUsageBadge" : "StudioImageUsageBadge"
						}
					>
						Unused
					</span>
				) : undefined
			}
			artwork={
				<span className="relative grid aspect-square w-66 max-w-full place-items-center">
					{url === undefined ? (
						<ImageIcon className="size-8 text-subtle" />
					) : (
						<MediaImage
							src={url}
							alt=""
							className="absolute inset-0 size-full object-contain"
							draggable={false}
							loading="lazy"
						/>
					)}
				</span>
			}
		/>
	);
};
