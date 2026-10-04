import { motion, useMotionValue, useScroll, useTransform } from "motion/react";
import { useEffect, useRef } from "react";
import { ArtworkImage } from "../../artwork/ui/ArtworkImage";
import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";

/** Mobile scroll owns the corruption blend; desktop crafting cannot heal this illustration. */
export function MobileBear() {
	const hostRef = useRef<HTMLDivElement>(null);
	const corruptedRef = useRef<HTMLImageElement>(null);
	const loaded = useMotionValue(false);
	const { scrollYProgress } = useScroll({
		target: hostRef,
		offset: [
			"start 0.85",
			"end 0.4",
		],
	});
	const corruption = useTransform(() => {
		// Track scroll before decode too, so loading cannot lose the Motion dependency.
		const progress = scrollYProgress.get();
		return loaded.get() ? progress : 0;
	});
	const healthy = useTransform(
		corruption,
		[
			0,
			1,
		],
		[
			1,
			0,
		],
	);
	useEffect(() => {
		const image = corruptedRef.current;
		if (image?.complete && image.naturalWidth > 0) loaded.set(true);
	}, [
		loaded,
	]);
	return (
		<div
			ref={hostRef}
			className="mobile-bear"
			data-ui="MobileBear"
		>
			<motion.div
				data-ui-pose="healthy"
				style={{
					opacity: healthy,
				}}
			>
				<ArtworkImage
					src={readWebsiteImageSourceFn("animal")}
					mobileSizes="min(calc(94vw - 60.16px), 358px)"
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
				/>
			</motion.div>
			<motion.div
				data-ui-pose="corrupted"
				style={{
					opacity: corruption,
				}}
			>
				<ArtworkImage
					ref={corruptedRef}
					src={readWebsiteImageSourceFn("animal-corrupted")}
					mobileSizes="min(calc(94vw - 60.16px), 358px)"
					width="1254"
					height="1254"
					loading="lazy"
					alt=""
					onLoad={() => loaded.set(true)}
				/>
			</motion.div>
		</div>
	);
}
