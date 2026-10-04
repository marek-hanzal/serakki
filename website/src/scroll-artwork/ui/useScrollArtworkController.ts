import { readMobileArtworkSourcesFn } from "../../artwork/fn/readMobileArtworkSourcesFn";
import { mobileMediaQuery } from "../../viewport/ui/useDesktopViewport";
import { useEffect, useRef, useState, type RefObject } from "react";

export namespace useScrollArtworkController {
	export interface Artwork {
		readonly source: string;
		readonly backgroundSource?: string;
	}

	export interface Props {
		readonly initialSource: string;
		readonly variants: readonly Artwork[];
		readonly repeatRandomly?: boolean;
		readonly mobileSizes?: string;
		/** A moving subject may occupy only part of its fixed offscreen-swap frame. */
		readonly seenRef?: RefObject<HTMLDivElement | null>;
		/** Must enclose both the current and next pose so an offscreen swap cannot reveal either. */
		readonly offscreenRef?: RefObject<HTMLDivElement | null>;
	}

	export interface Output {
		readonly hostRef: RefObject<HTMLDivElement | null>;
		readonly artwork: Artwork;
	}
}

const visibleRatioFn = (bounds: DOMRectReadOnly, width: number, height: number) => {
	const area = bounds.width * bounds.height;
	if (area <= 0) return 0;
	const visibleWidth = Math.max(0, Math.min(bounds.right, width) - Math.max(bounds.left, 0));
	const visibleHeight = Math.max(0, Math.min(bounds.bottom, height) - Math.max(bounds.top, 0));
	return (visibleWidth * visibleHeight) / area;
};

/** Each painted visit unlocks one subsequent variant, applied only outside the viewport. */
export function useScrollArtworkController({
	initialSource,
	variants,
	repeatRandomly = false,
	mobileSizes = "640px",
	seenRef,
	offscreenRef,
}: useScrollArtworkController.Props): useScrollArtworkController.Output {
	const hostRef = useRef<HTMLDivElement>(null);
	const [visible, setVisible] = useState(false);
	const [nearViewport, setNearViewport] = useState(false);
	const [enoughVisible, setEnoughVisible] = useState(false);
	const [documentVisible, setDocumentVisible] = useState(false);
	const [state, setState] = useState({
		index: 0,
		seen: false,
		failed: false,
	});
	const artwork = variants[state.index - 1] ?? {
		source: initialSource,
	};

	useEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const seenTarget = seenRef?.current ?? host;
		const offscreenTarget = offscreenRef?.current ?? host;
		const visibilityFn = () => setDocumentVisible(document.visibilityState === "visible");
		visibilityFn();
		document.addEventListener("visibilitychange", visibilityFn);
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.target === offscreenTarget) setVisible(entry.isIntersecting);
					if (entry.target === seenTarget)
						setEnoughVisible(entry.intersectionRatio >= 0.25);
				}
			},
			{
				threshold: [
					0,
					0.25,
				],
			},
		);
		observer.observe(offscreenTarget);
		if (seenTarget !== offscreenTarget) observer.observe(seenTarget);
		// Prepare another pose only near a possible return, never for a distant abandoned scene.
		const preloadObserver = new IntersectionObserver(
			([entry]) => setNearViewport(entry?.isIntersecting ?? false),
			{
				rootMargin: "600px 0px",
			},
		);
		preloadObserver.observe(offscreenTarget);
		return () => {
			observer.disconnect();
			preloadObserver.disconnect();
			document.removeEventListener("visibilitychange", visibilityFn);
		};
	}, [
		seenRef,
		offscreenRef,
	]);

	useEffect(() => {
		const host = hostRef.current;
		if (host === null || state.seen || !enoughVisible || !documentVisible) return;
		const seenTarget = seenRef?.current ?? host;
		let cancelled = false;
		let frame = 0;
		// Decode the actual rendered layers, including the initial illustration, before acknowledging.
		void Promise.all(Array.from(host.querySelectorAll("img"), (image) => image.decode())).then(
			() => {
				if (cancelled) return;
				frame = requestAnimationFrame(() => {
					frame = requestAnimationFrame(() => {
						if (
							document.visibilityState !== "visible" ||
							visibleRatioFn(
								seenTarget.getBoundingClientRect(),
								window.innerWidth,
								window.innerHeight,
							) < 0.25
						)
							return;
						setState((current) => ({
							...current,
							seen: true,
						}));
					});
				});
			},
			(cause) => {
				if (!cancelled) console.error("Scroll artwork failed to load.", cause);
			},
		);
		return () => {
			cancelled = true;
			cancelAnimationFrame(frame);
		};
	}, [
		state.index,
		state.seen,
		enoughVisible,
		documentVisible,
		seenRef,
	]);

	useEffect(() => {
		if (!state.seen || state.failed || visible || !nearViewport || !documentVisible) return;
		const candidates = repeatRandomly
			? variants.flatMap((variant, index) =>
					variant.source === artwork.source
						? []
						: [
								{
									artwork: variant,
									index: index + 1,
								},
							],
				)
			: [];
		const candidate = candidates[Math.floor(Math.random() * candidates.length)];
		const nextIndex = repeatRandomly ? candidate?.index : state.index + 1;
		const nextArtwork = repeatRandomly ? candidate?.artwork : variants[state.index];
		if (nextArtwork === undefined || nextIndex === undefined) return;
		let cancelled = false;
		const sources = [
			nextArtwork.source,
		];
		if (nextArtwork.backgroundSource !== undefined) sources.push(nextArtwork.backgroundSource);
		void Promise.all(
			sources.map((source) => {
				const image = new Image();
				if (window.matchMedia(mobileMediaQuery).matches) {
					const mobile = readMobileArtworkSourcesFn(source);
					image.sizes = mobileSizes;
					image.srcset = mobile.srcSet ?? "";
					image.src = mobile.src;
				} else image.src = source;
				return image.decode();
			}),
		).then(
			() => {
				if (cancelled) return;
				const host = hostRef.current;
				if (host === null) return;
				const offscreenTarget = offscreenRef?.current ?? host;
				// Decoding may finish before IntersectionObserver reports a return to the viewport.
				if (
					visibleRatioFn(
						offscreenTarget.getBoundingClientRect(),
						window.innerWidth,
						window.innerHeight,
					) > 0
				)
					return;
				setState({
					index: nextIndex,
					seen: false,
					failed: false,
				});
			},
			(cause) => {
				if (cancelled) return;
				console.error("Scroll artwork failed to load.", cause);
				setState((current) => ({
					...current,
					failed: true,
				}));
			},
		);
		return () => {
			cancelled = true;
		};
	}, [
		variants,
		repeatRandomly,
		state.index,
		artwork.source,
		state.seen,
		state.failed,
		mobileSizes,
		visible,
		nearViewport,
		documentVisible,
		offscreenRef,
	]);

	return {
		hostRef,
		artwork,
	};
}
