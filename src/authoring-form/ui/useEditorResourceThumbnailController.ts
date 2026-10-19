import { useState } from "react";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useResourceUrl } from "~/authoring-session/ui/ResourceUrlSession";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace useEditorResourceThumbnailController {
	export interface Props {
		readonly resourceUid: string | undefined;
	}
	export type Output =
		| {
				readonly status: "audio" | "fallback";
		  }
		| {
				readonly status: "image";
				readonly url: MediaUrl;
				readonly onFailureFn: () => void;
		  };
}

/** Audio stays metadata-only; visual failures remember identity while URL and load owners retain lifecycle. */
export const useEditorResourceThumbnailController = ({
	resourceUid,
}: useEditorResourceThumbnailController.Props): useEditorResourceThumbnailController.Output => {
	const project = useEditorProject();
	const resource = project.resources.find(({ uid }) => uid === resourceUid);
	const audio = resource?.type === "music" || resource?.type === "sfx";
	const url = useResourceUrl(audio ? undefined : resourceUid);
	const [failedUrlKey, setFailedUrlKeyFn] = useState<string>();
	const urlKey = url === undefined ? undefined : readMediaUrlKeyFn(url);
	if (audio)
		return {
			status: "audio",
		};
	if (url === undefined || failedUrlKey === urlKey)
		return {
			status: "fallback",
		};
	return {
		status: "image",
		url,
		onFailureFn: () => setFailedUrlKeyFn(urlKey),
	};
};
