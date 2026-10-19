import { useLayoutEffect, useMemo, useState } from "react";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { readMediaUrlKeyFn } from "~/resource-delivery/fn/readMediaUrlKeyFn";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

interface ImageDimensions {
	readonly width: number;
	readonly height: number;
}

export namespace useEditorVisualOverviewController {
	export interface Props {
		readonly resource: ProjectResourceSchema.Type;
		readonly url?: MediaUrl;
	}

	export interface Output {
		readonly dimensions: ImageDimensions | undefined;
		readonly imageKey: string;
		readonly onImageLoadFn: (image: HTMLImageElement) => void;
	}
}

/** Retains decoded facts only for one media lifetime; resource metadata never becomes another store. */
export const useEditorVisualOverviewController = ({
	resource,
	url,
}: useEditorVisualOverviewController.Props): useEditorVisualOverviewController.Output => {
	const imageKey = JSON.stringify([
		resource.uid,
		resource.type,
		resource.version,
		url === undefined ? undefined : readMediaUrlKeyFn(url),
	]);
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			imageKey,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const [measurement, setMeasurementFn] = useState<{
		readonly owner: object;
		readonly dimensions: ImageDimensions;
	}>();
	return {
		dimensions: measurement?.owner === owner ? measurement.dimensions : undefined,
		// The same boundary retires both the observer and the native image, including aliased URLs.
		imageKey,
		onImageLoadFn: (image) => {
			if (!owner.active || url === undefined) return;
			setMeasurementFn({
				owner,
				dimensions: {
					width: image.naturalWidth,
					height: image.naturalHeight,
				},
			});
		},
	};
};
