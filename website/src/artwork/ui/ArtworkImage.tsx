import type { ComponentProps } from "react";
import { readMobileArtworkSourcesFn } from "../fn/readMobileArtworkSourcesFn";
import { mobileMediaQuery } from "../../viewport/ui/useDesktopViewport";

/** Native picture selection works before hydration and chooses the matching viewport rendition. */
export function ArtworkImage({
	src,
	mobileSizes = "640px",
	...props
}: ComponentProps<"img"> & {
	readonly src: string;
	/** The scene owns its displayed slot size; desktop continues to use its exact source. */
	readonly mobileSizes?: string;
}) {
	const mobile = readMobileArtworkSourcesFn(src);
	return (
		<picture data-ui="ArtworkImage">
			<source
				media={mobileMediaQuery}
				srcSet={mobile.srcSet ?? mobile.src}
				sizes={mobileSizes}
			/>
			<img
				src={src}
				decoding="async"
				{...props}
				fetchPriority={
					props.fetchPriority ??
					(props.loading === "lazy" && props.alt === "" ? "low" : undefined)
				}
			/>
		</picture>
	);
}
