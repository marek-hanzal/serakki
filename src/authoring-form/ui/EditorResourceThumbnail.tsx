import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import { useResourceUrl } from "~/authoring-session/ui/ResourceUrlSession";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { AudioLines, ImageOff } from "lucide-react";
import { useState, type ReactNode } from "react";

const thumbnailSizeClassName = {
	input: "size-[var(--ak-control-min-height)]",
	lg: "size-24",
	md: "size-18",
	sm: "size-12",
	xl: "size-27",
} as const;

/** Audio references remain metadata-only until explicit preview; images request their own URL. */
export const EditorResourceThumbnail = ({
	resourceUid,
	size = "md",
}: {
	readonly resourceUid: string | undefined;
	readonly size?: keyof typeof thumbnailSizeClassName;
}) => {
	const project = useEditorProject();
	const resource = project.resources.find(({ uid }) => uid === resourceUid);
	const audio = resource?.type === "music" || resource?.type === "sfx";
	const url = useResourceUrl(audio ? undefined : resourceUid);
	const [failedUrlKey, setFailedUrlKeyFn] = useState<string>();
	const urlKey = url === undefined ? undefined : readMediaUrlKeyFn(url);
	let preview: ReactNode;
	if (audio) {
		preview = <AudioLines className="size-5 text-muted" />;
	} else if (url === undefined || failedUrlKey === urlKey) {
		preview = (
			<ImageOff className={size === "input" ? "size-4 text-subtle" : "size-6 text-subtle"} />
		);
	} else {
		preview = (
			<MediaImage
				src={url}
				alt=""
				className="size-full object-contain"
				draggable={false}
				onFailureFn={() => setFailedUrlKeyFn(urlKey)}
			/>
		);
	}
	return (
		<span
			data-ui="EditorResourceThumbnail"
			className={`grid ${thumbnailSizeClassName[size]} shrink-0 place-items-center overflow-hidden rounded-lg bg-canvas/70`}
		>
			{preview}
		</span>
	);
};
