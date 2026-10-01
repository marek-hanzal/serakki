import type { ComponentProps } from "react";
import { mobileMediaQuery } from "./useDesktopViewport";

/** Hidden desktop posters must not consume mobile bandwidth, even with JavaScript disabled. */
export function DesktopDemoImage(props: ComponentProps<"img">) {
	return (
		<picture data-ui="DesktopDemoImage">
			<source
				media={mobileMediaQuery}
				srcSet="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"
			/>
			<img {...props} />
		</picture>
	);
}
