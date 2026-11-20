import { ImageOff } from "lucide-react";
import { twMerge } from "tailwind-merge";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { useArtworkPreviewController } from "~studio/tile-rendering/ui/useArtworkPreviewController";

interface ArtworkPreviewProps extends useArtworkPreviewController.Props {
	readonly className?: string;
}

/** Shows the authored Artwork inside its full tile bounds. */
export const ArtworkPreview = ({ className, ...props }: ArtworkPreviewProps) => {
	const { hostRef, failed } = useArtworkPreviewController(props);
	return (
		<div
			className={twMerge("relative size-full overflow-hidden rounded-xl", className)}
			{...readDataUiFn({
				dataUi: "ArtworkPreview",
				state: {
					failed,
				},
			})}
		>
			<div
				ref={hostRef}
				className="size-full"
			/>
			{failed ? (
				<div className="absolute inset-0 grid place-items-center bg-canvas text-subtle">
					<ImageOff className="size-8" />
				</div>
			) : null}
		</div>
	);
};
