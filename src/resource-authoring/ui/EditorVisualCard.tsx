import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { Image as ImageIcon } from "lucide-react";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useResourceUrl } from "~/authoring-session/ui/ResourceUrlSession";

import { useTranslator } from "~/translation/ui/useTranslator";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { ArtworkCardLink } from "~/ui/ui/ArtworkCardLink";

export const EditorVisualCard = ({
	filter,
	query,
	resource,
	unused,
	type,
}: {
	readonly filter: "all" | "unused" | "with-note";
	readonly type: "artwork" | "image";
	readonly query: string;
	readonly resource: ProjectResourceSchema.Type;
	readonly unused: boolean;
}) => {
	const studioEntry = useStudioEntry();

	const translator = useTranslator();
	const project = useEditorProject();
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
				dataUi: type === "artwork" ? "EditorArtworkCard" : "EditorImageCard",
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
							type === "artwork" ? "EditorArtworkUsageBadge" : "EditorImageUsageBadge"
						}
					>
						{translator.textFn("Unused")}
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
