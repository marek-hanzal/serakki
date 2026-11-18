import * as m from "motion/react-m";
import { useBearArtworkController } from "~web/site-home/ui/useBearArtworkController";
import { ArtworkImage } from "~web/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~web/site-playground/fn/readWebsiteImageSourceFn";

/** Mobile scroll owns the corruption blend; desktop crafting cannot heal this illustration. */
export function MobileBear() {
	const { hostRef, corruptedOpacity, normalOpacity, markLoadedFn } = useBearArtworkController({});
	return (
		<div
			ref={hostRef}
			className="drop-shadow-[0_14px_28px_color-mix(in_srgb,var(--color-accent)_12.549%,transparent)] absolute w-[94%] h-[94%] right-[-3%] top-0 rotate-[7deg]"
			data-ui="MobileBear"
		>
			<m.div
				className="absolute inset-0"
				data-ui-pose="healthy"
				style={{
					opacity: normalOpacity,
				}}
			>
				<ArtworkImage
					src={readWebsiteImageSourceFn("animal")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
					className="object-contain w-full h-full"
				/>
			</m.div>
			<m.div
				className="absolute inset-0"
				data-ui-pose="corrupted"
				style={{
					opacity: corruptedOpacity,
				}}
			>
				<ArtworkImage
					src={readWebsiteImageSourceFn("animal-corrupted")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
					onReadyFn={markLoadedFn}
					className="object-contain w-full h-full"
				/>
			</m.div>
		</div>
	);
}
