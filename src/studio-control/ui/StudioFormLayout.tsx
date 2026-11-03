import type { PropsWithChildren, ReactNode } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

/** Editor forms fill the left half; an existing preview or related view may fill the right. */
export const StudioFormLayout = ({
	children,
	detail,
	fill = false,
}: PropsWithChildren<{
	readonly detail?: ReactNode;
	readonly fill?: boolean;
}>) => (
	<div
		className="grid w-full min-w-0 grid-cols-2 gap-6 py-6 data-[ui-fill=true]:h-full data-[ui-fill=true]:min-h-0 data-[ui-fill=true]:flex-1"
		{...readDataUiFn({
			dataUi: "StudioFormLayout",
			state: {
				fill,
			},
		})}
	>
		<div
			className="grid min-w-0 content-start gap-3 data-[ui-fill=true]:flex data-[ui-fill=true]:h-full data-[ui-fill=true]:min-h-0 data-[ui-fill=true]:flex-col"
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
