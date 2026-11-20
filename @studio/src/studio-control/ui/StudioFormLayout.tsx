import type { PropsWithChildren, ReactNode } from "react";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { Scrollable } from "~/primitive/ui/Scrollable";

/** Forms use a half-width pane, either centered or paired with a right-hand detail. */
export const StudioFormLayout = ({
	alignment = "left",
	children,
	detail,
	fill = false,
	scrollPanes = false,
}: PropsWithChildren<{
	readonly alignment?: "left" | "center";
	readonly detail?: ReactNode;
	readonly fill?: boolean;
	readonly scrollPanes?: boolean;
}>) => (
	<div
		className="grid w-full min-w-0 grid-cols-2 gap-6 py-6 data-[ui-alignment=center]:mx-auto data-[ui-alignment=center]:w-1/2 data-[ui-alignment=center]:grid-cols-1 data-[ui-fill=true]:h-full data-[ui-fill=true]:min-h-0 data-[ui-fill=true]:flex-1 data-[ui-scroll-panes=true]:gap-0 data-[ui-scroll-panes=true]:py-0"
		{...readDataUiFn({
			dataUi: "StudioFormLayout",
			state: {
				alignment,
				fill,
				scrollPanes,
			},
		})}
	>
		{/* A scrolling form keeps its natural height so its trailing padding remains reachable. */}
		<Scrollable
			axis={scrollPanes ? "vertical" : "none"}
			className="grid min-w-0 content-start gap-3 data-[ui-fill=true]:flex data-[ui-fill=true]:h-full data-[ui-fill=true]:min-h-0 data-[ui-fill=true]:flex-col data-[ui-scroll-panes=true]:block data-[ui-scroll-panes=true]:h-full data-[ui-scroll-panes=true]:space-y-3 data-[ui-scroll-panes=true]:py-6 data-[ui-scroll-panes=true]:pr-6"
			{...readDataUiFn({
				dataUi: "StudioFormPane",
				state: {
					fill: fill && !scrollPanes,
					scrollPanes,
				},
			})}
		>
			{children}
		</Scrollable>
		{detail === undefined && !scrollPanes ? null : (
			<Scrollable
				axis={scrollPanes ? "vertical" : "none"}
				className="min-h-0 min-w-0 data-[ui-fill=true]:h-full data-[ui-scroll-panes=true]:border-l data-[ui-scroll-panes=true]:border-line data-[ui-scroll-panes=true]:py-6 data-[ui-scroll-panes=true]:pl-6"
				{...readDataUiFn({
					dataUi: "StudioFormDetailPane",
					state: {
						fill,
						scrollPanes,
					},
				})}
			>
				{detail}
			</Scrollable>
		)}
	</div>
);
