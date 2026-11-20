import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { ItemArtwork } from "~/primitive/ui/ItemArtwork";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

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
		className="group/line-backdrop pointer-events-none absolute top-1/2 right-0 -z-10 size-[var(--ak-item-detail-line-input-size)] -translate-y-1/2 opacity-75 transition-opacity duration-300 ease-out data-[ui-color-available=true]:opacity-90 data-[ui-idle=false]:opacity-90 group-hover/production-row:data-[ui-rule-disabled=false]:opacity-90 group-hover/production-row:data-[ui-rule-disabled=false]:data-[ui-color-available=true]:opacity-100 group-hover/production-row:data-[ui-rule-disabled=false]:data-[ui-idle=false]:opacity-100"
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
			className="size-full"
			sourceUrl={sourceUrl}
			// Keep reveal layers mounted so a new job blends from the idle color state.
			colorFraction={progress ?? 1}
		/>
	</div>
);
