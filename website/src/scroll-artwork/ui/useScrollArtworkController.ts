import { readMobileArtworkSourceFn } from "../../artwork/fn/readMobileArtworkSourceFn";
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
}: useScrollArtworkController.Props): useScrollArtworkController.Output {
	const hostRef = useRef<HTMLDivElement>(null);
	const [visible, setVisible] = useState(false);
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
	const nextArtwork = variants[state.index];

	useEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const visibilityFn = () => setDocumentVisible(document.visibilityState === "visible");
		visibilityFn();
		document.addEventListener("visibilitychange", visibilityFn);
		const observer = new IntersectionObserver(
			(entries) => {
				setVisible(entries.some((entry) => entry.isIntersecting));
				setEnoughVisible(entries.some((entry) => entry.intersectionRatio >= 0.25));
			},
			{
				threshold: [
					0,
					0.25,
				],
			},
		);
		observer.observe(host);
		return () => {
			observer.disconnect();
			document.removeEventListener("visibilitychange", visibilityFn);
		};
	}, []);

	useEffect(() => {
		const host = hostRef.current;
		if (host === null || state.seen || !enoughVisible || !documentVisible) return;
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
								host.getBoundingClientRect(),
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
	]);

	useEffect(() => {
		if (nextArtwork === undefined || !state.seen || state.failed || visible) return;
		let cancelled = false;
		const sources = [
			nextArtwork.source,
		];
		if (nextArtwork.backgroundSource !== undefined) sources.push(nextArtwork.backgroundSource);
		void Promise.all(
			sources.map((source) => {
				const image = new Image();
				image.src = window.matchMedia(mobileMediaQuery).matches
					? readMobileArtworkSourceFn(source)
					: source;
				return image.decode();
			}),
		).then(
			() => {
				if (cancelled) return;
				const host = hostRef.current;
				if (host === null) return;
				// Decoding may finish before IntersectionObserver reports a return to the viewport.
				if (
					visibleRatioFn(
						host.getBoundingClientRect(),
						window.innerWidth,
						window.innerHeight,
					) > 0
				)
					return;
				setState((current) => ({
					index: current.index + 1,
					seen: false,
					failed: false,
				}));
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
		nextArtwork,
		state.seen,
		state.failed,
		visible,
	]);

	return {
		hostRef,
		artwork,
	};
}
