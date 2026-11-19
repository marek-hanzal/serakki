import { useState } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace useStudioResourceThumbnailController {
	export interface Props {
		readonly resourceUid: number | undefined;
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
export const useStudioResourceThumbnailController = ({
	resourceUid,
}: useStudioResourceThumbnailController.Props): useStudioResourceThumbnailController.Output => {
	const project = useStudioProject();
	const resource = project.resources.find(({ uid }) => uid === resourceUid);
	const audio = resource?.type === "music" || resource?.type === "sfx";
	const url = useResourceUrl(
		audio ? undefined : resourceUid,
		resource?.type === "artwork" ? "pack" : undefined,
	);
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
