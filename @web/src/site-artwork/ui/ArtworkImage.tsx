import type { ComponentProps } from "react";

import { useArtworkImageController } from "~web/site-artwork/ui/useArtworkImageController";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

interface ArtworkImageProps
	extends Omit<ComponentProps<"img">, "ref">,
		useArtworkImageController.Props {
	readonly src: string;
}

/**
 * Every replacement owns a fresh decode, including returning to a previously shown source.
 * The reserved frame reveals only a fully decoded image; an active native page transition captures
 * the final image and owns the fade instead. Loading, cache and lazy admission stay browser-owned.
 */
export function ArtworkImage(props: ArtworkImageProps) {
	return (
		<DecodedArtworkImage
			key={props.src}
			{...props}
		/>
	);
}

function DecodedArtworkImage({ ref, onReadyFn, ...props }: ArtworkImageProps) {
	const controller = useArtworkImageController({
		ref,
		onReadyFn,
	});
	return (
		<img
			decoding="async"
			{...props}
			ref={controller.attachImageFn}
			{...readDataUiFn({
				dataUi: "ArtworkImage",
				state: {
					ready: controller.reveal !== "pending",
					fade: controller.reveal === "fade",
				},
			})}
			fetchPriority={
				props.fetchPriority ??
				(props.loading === "lazy" && props.alt === "" ? "low" : undefined)
			}
		/>
	);
}
