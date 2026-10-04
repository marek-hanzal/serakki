import type { ComponentProps } from "react";

/** Native image loading shares one published source across both page compositions. */
export function ArtworkImage(
	props: ComponentProps<"img"> & {
		readonly src: string;
	},
) {
	return (
		<img
			data-ui="ArtworkImage"
			decoding="async"
			{...props}
			fetchPriority={
				props.fetchPriority ??
				(props.loading === "lazy" && props.alt === "" ? "low" : undefined)
			}
		/>
	);
}
