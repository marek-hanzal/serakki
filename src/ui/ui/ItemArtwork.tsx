import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { domAnimation, LazyMotion } from "motion/react";
import * as m from "motion/react-m";
import { twMerge } from "tailwind-merge";
import { match } from "ts-pattern";
import type { ComponentProps } from "react";

const artworkSizeClassName = {
	input: "size-[var(--ak-control-min-height)]",
	lg: "size-16",
	md: "size-12",
	sm: "size-11",
	xl: "size-36",
} as const;

export namespace ItemArtwork {
	export interface Props {
		readonly className?: string;
		readonly compositeUrl?: MediaUrl;
		readonly dataUi?: string;
		readonly imageClassName?: string;
		readonly onImageErrorFn?: () => void;
		readonly size?: keyof typeof artworkSizeClassName;
		readonly sourceUrl: MediaUrl;
		readonly loading?: ComponentProps<"img">["loading"];
		/** Fraction of the artwork revealed in color from the bottom, with a feathered boundary. */
		readonly colorFraction?: number;
	}
}

/** Renders the canonical single or top-left-to-bottom-right composite item artwork. */
export const ItemArtwork = ({
	className = "",
	compositeUrl,
	dataUi,
	imageClassName = "",
	onImageErrorFn,
	size = "sm",
	sourceUrl,
	loading,
	colorFraction,
}: ItemArtwork.Props) => {
	const layered = compositeUrl !== undefined;
	const depleted = 1 - Math.max(0, Math.min(1, colorFraction ?? 1));
	const boundary = match(depleted)
		.with(0, () => -8)
		.with(1, () => 108)
		.otherwise((fraction) => fraction * 100);
	const sharedImageClassName = "absolute object-contain";
	const artwork = (
		<>
			<MediaImage
				className={twMerge(
					sharedImageClassName,
					layered ? "top-0 left-0 size-3/4" : "inset-0 size-full",
					imageClassName,
				)}
				src={sourceUrl}
				loading={loading}
				alt=""
				draggable={false}
				onFailureFn={onImageErrorFn}
			/>
			{compositeUrl === undefined ? null : (
				<MediaImage
					className={twMerge(
						sharedImageClassName,
						"right-0 bottom-0 z-10 size-3/4",
						imageClassName,
					)}
					src={compositeUrl}
					loading={loading}
					alt=""
					draggable={false}
					onFailureFn={onImageErrorFn}
				/>
			)}
		</>
	);
	return (
		<span
			className={twMerge(
				`relative isolate block shrink-0 ${artworkSizeClassName[size]}`,
				className,
			)}
			data-ui={dataUi}
		>
			<span className="absolute inset-0 isolate drop-shadow-artwork">
				{colorFraction === undefined ? (
					artwork
				) : (
					<LazyMotion
						features={domAnimation}
						strict
					>
						{/* Complementary masks add premultiplied color and alpha without doubling translucent pixels.
                        Shadow belongs to the artwork composition, outside both masks and inside any caller frame. */}
						<m.span
							className="absolute inset-0 grayscale"
							initial={false}
							animate={{
								maskImage: `linear-gradient(to bottom, black ${boundary - 8}%, transparent ${boundary + 8}%)`,
							}}
							transition={{
								duration: 0.3,
								ease: "easeOut",
							}}
						>
							{artwork}
						</m.span>
						<m.span
							className="pointer-events-none absolute inset-0 z-20 mix-blend-plus-lighter"
							initial={false}
							animate={{
								maskImage: `linear-gradient(to bottom, transparent ${boundary - 8}%, black ${boundary + 8}%)`,
							}}
							transition={{
								duration: 0.3,
								ease: "easeOut",
							}}
						>
							{artwork}
						</m.span>
					</LazyMotion>
				)}
			</span>
		</span>
	);
};
