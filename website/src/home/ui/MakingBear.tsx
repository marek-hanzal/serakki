import { readWebsiteImageSourceFn } from "../../playground/config/websitePlayground";
import "../style/making-bear.css";
import { mobileMediaQuery } from "../../viewport/ui/useDesktopViewport";
import { readMobileArtworkSourceFn } from "../../artwork/fn/readMobileArtworkSourceFn";
import { animate, motion, useMotionValue, useScroll, useTransform } from "motion/react";
import { useEffect, useRef } from "react";

/** Cure blends out scroll-driven corruption; restock blends it back in. */
export function MakingBear({ healed }: { readonly healed: boolean }) {
	const hostRef = useRef<HTMLDivElement>(null);
	const corruptedRef = useRef<HTMLImageElement>(null);
	const loaded = useMotionValue(false);
	const healingBlend = useMotionValue(0);
	const { scrollYProgress } = useScroll({
		target: hostRef,
		offset: [
			"start 0.85",
			"end 0.4",
		],
	});
	const corruptedOpacity = useTransform(() => {
		// Motion collects dependencies on first evaluation, even before the image has loaded.
		const progress = scrollYProgress.get();
		const ready = loaded.get();
		const cure = healingBlend.get();
		return ready ? progress * (1 - cure) : 0;
	});
	const normalOpacity = useTransform(
		corruptedOpacity,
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
		// Blend the live scroll contribution so scrolling during reset cannot cause a snap.
		const animation = animate(healingBlend, healed ? 1 : 0, {
			duration: 0.8,
			ease: "easeInOut",
		});
		return () => animation.stop();
	}, [
		healed,
		healingBlend,
	]);
	useEffect(() => {
		const image = corruptedRef.current;
		if (image?.complete && image.naturalWidth > 0) loaded.set(true);
	}, [
		loaded,
	]);
	return (
		<div
			ref={hostRef}
			className="making-bear"
			data-ui="MakingBear"
		>
			<picture data-ui="ArtworkImage">
				<source
					media={mobileMediaQuery}
					srcSet={readMobileArtworkSourceFn(readWebsiteImageSourceFn("animal"))}
				/>
				<motion.img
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
			</picture>
			<picture data-ui="ArtworkImage">
				<source
					media={mobileMediaQuery}
					srcSet={readMobileArtworkSourceFn(readWebsiteImageSourceFn("animal-corrupted"))}
				/>
				<motion.img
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
					onLoad={() => loaded.set(true)}
				/>
			</picture>
		</div>
	);
}
