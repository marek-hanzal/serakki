import { motion } from "motion/react";
import { useBearArtworkController } from "~/site-home/ui/useBearArtworkController";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";

/** Mobile scroll owns the corruption blend; desktop crafting cannot heal this illustration. */
export function MobileBear() {
	const { hostRef, corruptedRef, corruptedOpacity, normalOpacity, markLoadedFn } =
		useBearArtworkController({});
	return (
		<div
			ref={hostRef}
			className="mobile-bear"
			data-ui="MobileBear"
		>
			<motion.div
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
				/>
			</motion.div>
			<motion.div
				data-ui-pose="corrupted"
				style={{
					opacity: corruptedOpacity,
				}}
			>
				<ArtworkImage
					ref={corruptedRef}
					src={readWebsiteImageSourceFn("animal-corrupted")}
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
					onLoad={markLoadedFn}
				/>
			</motion.div>
		</div>
	);
}
