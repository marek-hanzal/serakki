import { useState } from "react";
import { useResourceUrl } from "~/authoring-session/ui/ResourceUrlSession";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace useEditorItemThumbnailController {
	export interface Props {
		readonly resourceUids: ItemSchema.Type["artwork"]["default"];
	}
	export type Output =
		| {
				readonly status: "fallback";
		  }
		| {
				readonly status: "ready";
				readonly backgroundUrl: MediaUrl;
				readonly foregroundUrl: MediaUrl | undefined;
				readonly onImageErrorFn: () => void;
		  };
}

/** Remembers only failed composition identity; URL leases and load retirement stay with their existing owners. */
export const useEditorItemThumbnailController = ({
	resourceUids,
}: useEditorItemThumbnailController.Props): useEditorItemThumbnailController.Output => {
	const backgroundUrl = useResourceUrl(resourceUids[0]);
	const foregroundUrl = useResourceUrl(resourceUids[1]);
	const [failedImageKey, setFailedImageKeyFn] = useState<string>();
	const imageKey = JSON.stringify([
		backgroundUrl === undefined ? undefined : readMediaUrlKeyFn(backgroundUrl),
		foregroundUrl === undefined ? undefined : readMediaUrlKeyFn(foregroundUrl),
	]);
	const missingForeground = resourceUids[1] !== undefined && foregroundUrl === undefined;
	if (backgroundUrl === undefined || missingForeground || failedImageKey === imageKey)
		return {
			status: "fallback",
		};
	return {
		status: "ready",
		backgroundUrl,
		foregroundUrl,
		onImageErrorFn: () => setFailedImageKeyFn(imageKey),
	};
};
