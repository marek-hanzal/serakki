import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import "~/site-home/style/making-bear.css";
import { motion } from "motion/react";
import { useBearArtworkController } from "~/site-home/ui/useBearArtworkController";

/** A successful cure blends out scroll-driven corruption for this document visit. */
export function MakingBear({ healed }: { readonly healed: boolean }) {
	const { hostRef, corruptedRef, corruptedOpacity, normalOpacity, markLoadedFn } =
		useBearArtworkController({
			healed,
		});
	return (
		<div
			ref={hostRef}
			className="making-bear"
			data-ui="MakingBear"
		>
			<motion.img
				data-ui="ArtworkImage"
				src={readWebsiteImageSourceFn("animal")}
				width="1254"
				height="1254"
				alt=""
				loading="lazy"
				decoding="async"
				style={{
					opacity: normalOpacity,
				}}
			/>
			<motion.img
				data-ui="ArtworkImage"
				ref={corruptedRef}
				src={readWebsiteImageSourceFn("animal-corrupted")}
				width="1254"
				height="1254"
				alt=""
				loading="lazy"
				decoding="async"
				style={{
					opacity: corruptedOpacity,
				}}
				onLoad={markLoadedFn}
			/>
		</div>
	);
}
