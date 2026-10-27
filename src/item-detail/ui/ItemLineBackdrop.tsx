import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { ItemArtwork } from "~/ui/ui/ItemArtwork";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

/** Shared visual identity for a production row; its owner supplies the exact work progress. */
export const ItemLineBackdrop = ({
	sourceUrl,
	progress,
	colorAvailable,
	ruleDisabled,
}: {
	readonly sourceUrl: MediaUrl;
	readonly progress?: number;
	readonly colorAvailable: boolean;
	readonly ruleDisabled: boolean;
}) => (
	<div
		className="group/line-backdrop pointer-events-none absolute top-1/2 right-0 -z-10 h-[var(--ak-item-detail-line-artwork-height)] w-[var(--ak-item-detail-line-artwork-width)] -translate-y-1/2 opacity-75 transition-opacity duration-300 ease-out data-[ui-color-available=true]:opacity-90 data-[ui-idle=false]:opacity-90 group-hover/production-row:data-[ui-rule-disabled=false]:opacity-90 group-hover/production-row:data-[ui-rule-disabled=false]:data-[ui-color-available=true]:opacity-100 group-hover/production-row:data-[ui-rule-disabled=false]:data-[ui-idle=false]:opacity-100 [mask-image:var(--ak-item-detail-line-artwork-fade)]"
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
);
