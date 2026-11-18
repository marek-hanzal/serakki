import { Cause, Effect, Exit } from "effect";
import { selectNextScrollArtworkFx } from "~web/scroll-artwork/fx/selectNextScrollArtworkFx";
import type { ScrollArtwork } from "~web/scroll-artwork/type/ScrollArtwork";
import { useEffect, useRef, useState, type RefObject } from "react";

export namespace useScrollArtworkController {
	export interface Props {
		readonly initialSource: string;
		readonly variants: readonly ScrollArtwork[];
		readonly repeatRandomly?: boolean;
		/** A moving subject may occupy only part of its fixed offscreen-swap frame. */
		readonly seenRef?: RefObject<HTMLDivElement | null>;
		/** Must enclose both the current and next pose so an offscreen swap cannot reveal either. */
		readonly offscreenRef?: RefObject<HTMLDivElement | null>;
	}

	export interface Output {
		readonly hostRef: RefObject<HTMLDivElement | null>;
		readonly artwork: ScrollArtwork;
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
		// biome-ignore lint/plugin/review-long-condition: Loading requires an admitted artwork near the viewport in a visible document, without replacing a visible image or retrying a failed one.
		if (!state.seen || state.failed || visible || !nearViewport || !documentVisible) return;
		const controller = new AbortController();
		let cancelled = false;
		void Effect.runPromiseExit(
			selectNextScrollArtworkFx({
				variants,
				index: state.index,
				currentSource: artwork.source,
				repeatRandomly,
			}),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (cancelled) return;
			if (Exit.isFailure(exit)) {
				if (!Cause.hasInterruptsOnly(exit.cause))
					console.error("Scroll artwork selection failed.", exit.cause);
				return;
			}
			if (exit.value === undefined) return;
			const { artwork: nextArtwork, index: nextIndex } = exit.value;
			const sources = [
				nextArtwork.source,
			];
			if (nextArtwork.backgroundSource !== undefined)
				sources.push(nextArtwork.backgroundSource);
			void Promise.all(
				sources.map((source) => {
					const image = new Image();
					image.src = source;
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
		});
		return () => {
			cancelled = true;
			controller.abort();
		};
	}, [
		variants,
		repeatRandomly,
		state.index,
		artwork.source,
		state.seen,
		state.failed,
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
