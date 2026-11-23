import type { PropsWithChildren, ReactNode } from "react";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

/** Forms use a half-width pane, either centered or paired with a right-hand detail. */
export const StudioFormLayout = ({
	alignment = "left",
	children,
	detail,
	fill = false,
}: PropsWithChildren<{
	readonly alignment?: "left" | "center";
	readonly detail?: ReactNode;
	readonly fill?: boolean;
}>) => (
	<div
		className="grid w-full min-w-0 grid-cols-2 gap-6 py-6 data-[ui-alignment=center]:mx-auto data-[ui-alignment=center]:w-1/2 data-[ui-alignment=center]:grid-cols-1 data-[ui-fill=true]:h-full data-[ui-fill=true]:min-h-0 data-[ui-fill=true]:flex-1"
		{...readDataUiFn({
			dataUi: "StudioFormLayout",
			state: {
				alignment,
				fill,
			},
		})}
	>
		<div
			className="grid min-h-0 min-w-0 content-start gap-3 data-[ui-fill=true]:flex data-[ui-fill=true]:h-full data-[ui-fill=true]:flex-col"
			{...readDataUiFn({
				dataUi: "StudioFormPane",
				state: {
					fill,
				},
			})}
		>
			{children}
		</div>
		{detail === undefined ? null : (
			<div
				className="min-h-0 min-w-0 data-[ui-fill=true]:h-full"
				{...readDataUiFn({
					dataUi: "StudioFormDetailPane",
					state: {
						fill,
					},
				})}
			>
				{detail}
			</div>
		)}
	</div>
);
