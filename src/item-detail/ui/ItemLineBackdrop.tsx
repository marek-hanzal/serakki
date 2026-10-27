import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { Play } from "lucide-react";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

/** Shared visual identity for a production row; its owner supplies the exact work progress. */
export const ItemLineBackdrop = ({
	sourceUrl,
	progress,
	colorAvailable,
	ruleDisabled,
	playCue,
}: {
	readonly sourceUrl: MediaUrl;
	readonly progress?: number;
	readonly colorAvailable: boolean;
	readonly ruleDisabled: boolean;
	readonly playCue: boolean;
}) => (
	<div
		className="group/line-backdrop pointer-events-none absolute inset-y-0 right-0 -z-10 w-[42%] opacity-60 transition-opacity duration-300 ease-out data-[ui-color-available=true]:opacity-80 data-[ui-idle=false]:opacity-80 group-hover/production-row:opacity-80 group-hover/production-row:data-[ui-color-available=true]:opacity-100 group-hover/production-row:data-[ui-idle=false]:opacity-100 [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_72%)]"
		{...readDataUiFn({
			dataUi: "ItemLineBackdrop",
			state: {
				idle: progress === undefined,
				colorAvailable,
				ruleDisabled,
			},
		})}
	>
		<ItemArtwork
			className="size-full transition-[filter] duration-300 ease-out group-data-[ui-idle=true]/line-backdrop:grayscale group-data-[ui-rule-disabled=true]/line-backdrop:grayscale group-data-[ui-idle=true]/line-backdrop:group-data-[ui-color-available=true]/line-backdrop:grayscale-0"
			imageClassName="object-cover"
			sourceUrl={sourceUrl}
			colorFraction={progress}
		/>
		<span
			className="absolute top-1/2 left-1/2 size-16 -translate-x-1/2 -translate-y-1/2 opacity-0 transition-opacity duration-300 ease-out data-[ui-visible=true]:opacity-90 group-hover/production-row:data-[ui-visible=true]:opacity-100"
			{...readDataUiFn({
				dataUi: "ItemLinePlayCue",
				state: {
					visible: playCue && progress === undefined,
				},
			})}
		>
			<Play className="absolute inset-0 size-full translate-x-1 translate-y-1 fill-current text-accent/40" />
			<Play className="relative size-full fill-current text-muted" />
		</span>
	</div>
);
