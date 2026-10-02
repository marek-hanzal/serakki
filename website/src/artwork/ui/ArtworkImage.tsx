import type { ComponentProps } from "react";
import { readMobileArtworkSourceFn } from "../fn/readMobileArtworkSourceFn";
import { mobileMediaQuery } from "../../viewport/ui/useDesktopViewport";

/** Native picture selection works before hydration and chooses the matching viewport rendition. */
export function ArtworkImage({
	src,
	...props
}: ComponentProps<"img"> & {
	readonly src: string;
}) {
	return (
		<picture data-ui="ArtworkImage">
			<source
				media={mobileMediaQuery}
				srcSet={readMobileArtworkSourceFn(src)}
			/>
			<img
				src={src}
				decoding="async"
				{...props}
			/>
		</picture>
	);
}
