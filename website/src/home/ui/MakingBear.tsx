import { motion, useMotionValue, useScroll, useTransform } from "motion/react";
import { useEffect, useRef } from "react";

/** This illustration follows scroll continuously, independently of queued landmark changes. */
export function MakingBear() {
	const hostRef = useRef<HTMLDivElement>(null);
	const corruptedRef = useRef<HTMLImageElement>(null);
	const loaded = useMotionValue(false);
	const { scrollYProgress } = useScroll({
		target: hostRef,
		offset: [
			"start 1",
			"end 0.4",
		],
	});
	const corruptedOpacity = useTransform(() => {
		// Motion collects dependencies on first evaluation, even before the image has loaded.
		const progress = scrollYProgress.get();
		return loaded.get() ? progress : 0;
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
			<motion.img
				src="/media/world/teddy-bear.png"
				width="1254"
				height="1254"
				alt=""
				style={{
					opacity: normalOpacity,
				}}
			/>
			<motion.img
				ref={corruptedRef}
				src="/media/world/corrupted-teddy-bear.png"
				width="1254"
				height="1254"
				alt=""
				style={{
					opacity: corruptedOpacity,
				}}
				onLoad={() => loaded.set(true)}
			/>
		</div>
	);
}
