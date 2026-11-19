import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useState } from "react";
import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace useStudioItemThumbnailController {
	export interface Props {
		readonly materialUid: ItemSchema.Type["artwork"]["materialUid"];
	}
	export type Output =
		| {
				readonly status: "fallback";
		  }
		| {
				readonly status: "ready";
				readonly sourceUrl: MediaUrl;
				readonly onImageErrorFn: () => void;
		  };
}

/** Remembers only failed image identity; URL leases and load retirement stay with their existing owners. */
export const useStudioItemThumbnailController = ({
	materialUid,
}: useStudioItemThumbnailController.Props): useStudioItemThumbnailController.Output => {
	const { config } = useStudioProject();
	const material = readArtworkMaterialFn({
		materials: config.materials,
		uid: materialUid,
	});
	const sourceUrl = useResourceUrl(material?.artworkUid, "pack");
	const [failedImageKey, setFailedImageKeyFn] = useState<string>();
	const imageKey = sourceUrl === undefined ? undefined : readMediaUrlKeyFn(sourceUrl);
	if (sourceUrl === undefined || failedImageKey === imageKey)
		return {
			status: "fallback",
		};
	return {
		status: "ready",
		sourceUrl,
		onImageErrorFn: () => setFailedImageKeyFn(imageKey),
	};
};
