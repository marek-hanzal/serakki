import { LoaderCircle, PackageOpen, Play, type LucideIcon } from "lucide-react";
import { match } from "ts-pattern";
import { useGamePreviewController } from "~/game-selector/ui/useGamePreviewController";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";

/** A catalog card's artwork over one preview controller; hosts may replace the pending and fallback icons. */
export const GamePreview = ({
	iconUrl,
	opening = false,
	pending = false,
	pendingIcon: PendingIcon = PackageOpen,
	fallbackIcon: FallbackIcon = Play,
}: {
	readonly opening?: boolean;
	readonly pendingIcon?: LucideIcon;
	readonly fallbackIcon?: LucideIcon;
} & useGamePreviewController.Props) => {
	const preview = useGamePreviewController({
		iconUrl,
		pending,
	});
	return (
		<div
			className="group/preview absolute inset-0 grid place-items-center bg-[color-mix(in_srgb,var(--ak-accent)_8%,var(--ak-canvas))] group-data-[ui-locked=true]/game:saturate-35"
			{...readDataUiFn({
				dataUi: "GamePreview",
				state: {
					opening,
				},
			})}
		>
			{match(preview)
				.with(
					{
						status: "pending",
					},
					() => <PendingIcon className="size-16 text-subtle/40" />,
				)
				.with(
					{
						status: "image",
					},
					({ url, key, onFailureFn }) => (
						<MediaImage
							key={key}
							src={url}
							alt=""
							className="size-full object-contain p-4 transition-[transform,opacity] duration-300 ease-out group-hover/game:scale-105 group-data-[ui-opening=true]/preview:opacity-60"
							onFailureFn={onFailureFn}
						/>
					),
				)
				.with(
					{
						status: "fallback",
					},
					() => <FallbackIcon className="size-14 text-accent" />,
				)
				.exhaustive()}
			{opening ? (
				<LoaderCircle className="pointer-events-none absolute size-8 animate-spin text-accent" />
			) : null}
		</div>
	);
};
