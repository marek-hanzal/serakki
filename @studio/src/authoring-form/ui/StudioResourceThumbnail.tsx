import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { AudioLines, ImageOff } from "lucide-react";
import { match } from "ts-pattern";
import { useStudioResourceThumbnailController } from "~studio/authoring-form/ui/useStudioResourceThumbnailController";

const thumbnailSizeClassName = {
	input: "size-[var(--ak-control-min-height)]",
	lg: "size-24",
	md: "size-18",
	sm: "size-12",
	xl: "size-27",
} as const;

interface StudioResourceThumbnailProps extends useStudioResourceThumbnailController.Props {
	readonly size?: keyof typeof thumbnailSizeClassName;
}

/** Audio references remain metadata-only until explicit preview; images request their own URL. */
export const StudioResourceThumbnail = ({
	resourceUid,
	size = "md",
}: StudioResourceThumbnailProps) => {
	const preview = useStudioResourceThumbnailController({
		resourceUid,
	});
	return (
		<span
			data-ui="StudioResourceThumbnail"
			className={`grid ${thumbnailSizeClassName[size]} shrink-0 place-items-center overflow-hidden rounded-lg bg-canvas/70`}
		>
			{match(preview)
				.with(
					{
						status: "audio",
					},
					() => <AudioLines className="size-5 text-muted" />,
				)
				.with(
					{
						status: "fallback",
					},
					() => (
						<ImageOff
							className={
								size === "input" ? "size-4 text-subtle" : "size-6 text-subtle"
							}
						/>
					),
				)
				.with(
					{
						status: "image",
					},
					({ url, onFailureFn }) => (
						<MediaImage
							src={url}
							alt=""
							className="size-full object-contain"
							draggable={false}
							onFailureFn={onFailureFn}
						/>
					),
				)
				.exhaustive()}
		</span>
	);
};
