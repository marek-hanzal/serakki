import type { PropsWithChildren, ReactNode } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Scrollable } from "~/ui/ui/Scrollable";

/** Editor forms fill the left half; an existing preview or related view may fill the right. */
export const StudioFormLayout = ({
	children,
	detail,
	fill = false,
	scrollPanes = false,
}: PropsWithChildren<{
	readonly detail?: ReactNode;
	readonly fill?: boolean;
	readonly scrollPanes?: boolean;
}>) => (
	<div
		className="grid w-full min-w-0 grid-cols-2 gap-6 py-6 data-[ui-fill=true]:h-full data-[ui-fill=true]:min-h-0 data-[ui-fill=true]:flex-1 data-[ui-scroll-panes=true]:gap-0 data-[ui-scroll-panes=true]:py-0"
		{...readDataUiFn({
			dataUi: "StudioFormLayout",
			state: {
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
