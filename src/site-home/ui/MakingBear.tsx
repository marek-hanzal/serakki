import { readWebsiteImageSourceFn } from "~/site-playground/config/websitePlayground";
import "~/site-home/style/making-bear.css";
import { motion } from "motion/react";
import { useBearArtworkController } from "~/site-home/ui/useBearArtworkController";
import { ArtworkImage } from "~/site-artwork/ui/ArtworkImage";

const MotionArtworkImage = motion.create(ArtworkImage);

/** A successful cure blends out scroll-driven corruption for this document visit. */
export function MakingBear({ healed }: { readonly healed: boolean }) {
	const { hostRef, corruptedOpacity, normalOpacity, markLoadedFn } = useBearArtworkController({
		healed,
	});
	return (
		<div
			ref={hostRef}
			className="making-bear"
			data-ui="MakingBear"
		>
			<MotionArtworkImage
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
			<MotionArtworkImage
				src={readWebsiteImageSourceFn("animal-corrupted")}
				width="1254"
				height="1254"
				alt=""
				loading="lazy"
				decoding="async"
				style={{
					opacity: corruptedOpacity,
				}}
				onReadyFn={markLoadedFn}
			/>
		</div>
	);
}
