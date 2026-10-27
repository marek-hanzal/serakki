import type { ComponentProps } from "react";
import type { readMarkdownResourceFn } from "~/game-config-resource/fn/readMarkdownResourceFn";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";

/** Artwork occupies a square; Images keep their intrinsic ratio inside the letter's available width. */
export const MarkdownResourceImage = ({
	reference,
	src,
	alt,
	title,
}: {
	readonly reference: readMarkdownResourceFn.Reference;
	readonly src: MediaUrl | undefined;
} & Pick<ComponentProps<"img">, "alt" | "title">) =>
	src === undefined ? (
		<span
			className="text-subtle"
			data-ui="MissingMarkdownResource"
		>
			{alt || `${reference.resourceType}:${reference.resourceUid}`}
		</span>
	) : (
		<MediaImage
			src={src}
			alt={alt}
			title={title}
			draggable={false}
			data-ui="MarkdownResourceImage"
			data-resource-type={reference.resourceType}
			className="inline-block max-w-full align-middle object-contain data-[resource-type=artwork]:aspect-square data-[resource-type=artwork]:w-32 data-[resource-type=artwork]:h-auto data-[resource-type=image]:h-auto data-[resource-type=image]:w-auto data-[resource-type=image]:max-h-96"
		/>
	);
