import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useState } from "react";
import { useResourceUrl } from "~/authoring-session/ui/useResourceUrl";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace useStudioItemThumbnailController {
	export interface Props {
		readonly materialUids: ItemSchema.Type["artwork"]["default"];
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
export const useStudioItemThumbnailController = ({
	materialUids,
}: useStudioItemThumbnailController.Props): useStudioItemThumbnailController.Output => {
	const { config } = useStudioProject();
	const backgroundMaterial = readArtworkMaterialFn({
		materials: config.materials,
		uid: materialUids[0],
	});
	const foregroundMaterial =
		materialUids[1] === undefined
			? undefined
			: readArtworkMaterialFn({
					materials: config.materials,
					uid: materialUids[1],
				});
	const backgroundUrl = useResourceUrl(backgroundMaterial?.artworkUid);
	const foregroundUrl = useResourceUrl(foregroundMaterial?.artworkUid);
	const [failedImageKey, setFailedImageKeyFn] = useState<string>();
	const imageKey = JSON.stringify([
		backgroundUrl === undefined ? undefined : readMediaUrlKeyFn(backgroundUrl),
		foregroundUrl === undefined ? undefined : readMediaUrlKeyFn(foregroundUrl),
	]);
	const missingForeground = materialUids[1] !== undefined && foregroundUrl === undefined;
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
