import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import { twMerge } from "tailwind-merge";
import { ImageOff } from "lucide-react";
import { useStudioItemThumbnailController } from "~/authoring-form/ui/useStudioItemThumbnailController";

const thumbnailSizeClassName = {
	input: "size-[var(--ak-control-min-height)]",
	lg: "size-24",
	md: "size-18",
	sm: "size-16.5",
	xl: "size-54",
} as const;

const missingImageSizeClassName = {
	input: "size-4",
	lg: "size-8",
	md: "size-6",
	sm: "size-6",
	xl: "size-12",
} as const;

interface StudioItemThumbnailProps extends useStudioItemThumbnailController.Props {
	readonly className?: string;
	readonly imageClassName?: string;
	readonly size?: keyof typeof thumbnailSizeClassName;
}

/** Renders the complete default item composition from back to front. */
export const StudioItemThumbnail = ({
	className,
	imageClassName,
	materialUids,
	size = "lg",
}: StudioItemThumbnailProps) => {
	const controller = useStudioItemThumbnailController({
		materialUids,
	});
	if (controller.status === "ready") {
		return (
			<ItemArtwork
				className={twMerge(
					`${thumbnailSizeClassName[size]} overflow-hidden rounded-xl bg-canvas/70`,
					className,
				)}
				compositeUrl={controller.foregroundUrl}
				dataUi="StudioItemThumbnail"
				imageClassName={imageClassName}
				onImageErrorFn={controller.onImageErrorFn}
				size={size}
				sourceUrl={controller.backgroundUrl}
			/>
		);
	}
	return (
		<div
			className={twMerge(
				`relative grid ${thumbnailSizeClassName[size]} shrink-0 place-items-center overflow-hidden rounded-xl bg-canvas/70`,
				className,
			)}
			data-ui="StudioItemThumbnail"
		>
			<ImageOff className={twMerge("text-subtle", missingImageSizeClassName[size])} />
		</div>
	);
};
