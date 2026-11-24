import type { ComponentProps } from "react";
import { twMerge } from "tailwind-merge";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

/** Provides the root-object content surface shared by Studio forms and details. */
export const StudioRootCard = ({
	children,
	className,
	dataUi = "StudioRootCard",
	state = {},
	...props
}: ComponentProps<"div"> & {
	readonly dataUi?: string;
	/** Semantic state projected beside `dataUi` as `data-ui-*` attributes. */
	readonly state?: readDataUiFn.State;
}) => (
	<div
		{...props}
		className={twMerge("grid gap-3", className)}
		{...readDataUiFn({
			dataUi,
			state,
		})}
	>
		{children}
	</div>
);
