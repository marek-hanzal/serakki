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
	<>
		<div
			className="group/line-backdrop pointer-events-none absolute inset-y-0 right-0 -z-10 w-[42%] opacity-75 transition-opacity duration-300 ease-out data-[ui-color-available=true]:opacity-90 data-[ui-idle=false]:opacity-90 group-hover/production-row:data-[ui-rule-disabled=false]:opacity-90 group-hover/production-row:data-[ui-rule-disabled=false]:data-[ui-color-available=true]:opacity-100 group-hover/production-row:data-[ui-rule-disabled=false]:data-[ui-idle=false]:opacity-100 [mask-image:linear-gradient(to_bottom,transparent,black_30%,black_70%,transparent)]"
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
				// Keep reveal layers mounted so a new job blends from the idle color state.
				colorFraction={progress ?? 1}
			/>
		</div>
		<span
			className="pointer-events-none absolute top-1/2 left-1/2 z-10 size-16 -translate-x-1/2 -translate-y-1/2 opacity-0 transition-opacity duration-300 ease-out data-[ui-visible=true]:opacity-90 group-hover/production-row:data-[ui-visible=true]:opacity-100"
			{...readDataUiFn({
				dataUi: "ItemLinePlayCue",
				state: {
					visible: playCue && progress === undefined && !ruleDisabled,
				},
			})}
		>
			<Play className="absolute inset-0 size-full translate-x-1 translate-y-1 fill-current text-accent/40" />
			<Play className="relative size-full fill-current text-muted" />
		</span>
	</>
);
