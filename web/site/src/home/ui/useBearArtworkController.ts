import { animate, useMotionValue, useScroll, useTransform, type MotionValue } from "motion/react";
import { useEffect, useRef, type RefObject } from "react";

export namespace useBearArtworkController {
	export interface Props {
		readonly healed?: boolean;
	}
	export interface Output {
		readonly hostRef: RefObject<HTMLDivElement | null>;
		readonly corruptedRef: RefObject<HTMLImageElement | null>;
		readonly corruptedOpacity: MotionValue<number>;
		readonly normalOpacity: MotionValue<number>;
		readonly markLoadedFn: () => void;
	}
}

/** Scroll blends only decoded corruption; a confirmed craft may permanently heal this visit. */
export function useBearArtworkController({
	healed = false,
}: useBearArtworkController.Props): useBearArtworkController.Output {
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
		if (!healed) return;
		const animation = animate(healingBlend, 1, {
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
	return {
		hostRef,
		corruptedRef,
		corruptedOpacity,
		normalOpacity,
		markLoadedFn: () => loaded.set(true),
	};
}
