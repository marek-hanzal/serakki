import "../style/edge-scenes.css";
import { readMobileArtworkSourceFn } from "../../artwork/fn/readMobileArtworkSourceFn";
import { mobileMediaQuery } from "../../viewport/ui/useDesktopViewport";
import { type ComponentType, useCallback, useEffect, useRef, useState } from "react";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

export namespace EdgeEasterEggPool {
	export interface SceneProps {
		readonly finishFn: () => void;
	}

	export interface Animation {
		readonly sources: readonly string[];
		readonly Scene: ComponentType<SceneProps>;
	}

	export interface Props {
		readonly row: string;
		readonly repeatWhileVisible?: boolean;
		readonly animations: readonly [
			Animation,
			...Animation[],
		];
	}
}

interface PoolState {
	readonly run: number;
	readonly animation?: EdgeEasterEggPool.Animation;
}

/** Rows admit standalone scenes; only ambient rows repeat and stop outside the viewport. */
export function EdgeEasterEggPool({
	row,
	animations,
	repeatWhileVisible = false,
}: EdgeEasterEggPool.Props) {
	const hostRef = useRef<HTMLDivElement>(null);
	const visit = useRef<"new" | "admitted" | "failed">("new");
	const [viewportHeight, setViewportHeight] = useState(0);
	const [visible, setVisible] = useState(false);
	const [inViewport, setInViewport] = useState(false);
	const [documentVisible, setDocumentVisible] = useState(false);
	const [state, setState] = useState<PoolState>({
		run: 0,
	});
	const Scene = state.animation?.Scene;

	useEffect(() => {
		const resizeFn = () => setViewportHeight(window.innerHeight);
		const visibilityFn = () => setDocumentVisible(document.visibilityState === "visible");
		resizeFn();
		visibilityFn();
		window.addEventListener("resize", resizeFn);
		document.addEventListener("visibilitychange", visibilityFn);
		return () => {
			window.removeEventListener("resize", resizeFn);
			document.removeEventListener("visibilitychange", visibilityFn);
		};
	}, []);

	useEffect(() => {
		const host = hostRef.current;
		if (host === null || viewportHeight === 0) return;
		const observer = new IntersectionObserver(
			(entries) =>
				setVisible(
					entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5),
				),
			{
				// Observer percentage margins use width; both insets must follow viewport height.
				rootMargin: `${-viewportHeight * 0.2}px 0px ${-viewportHeight * 0.2}px 0px`,
				threshold: 0.5,
			},
		);
		observer.observe(host);
		const viewportObserver = repeatWhileVisible
			? new IntersectionObserver((entries) =>
					setInViewport(entries.some((entry) => entry.isIntersecting)),
				)
			: undefined;
		viewportObserver?.observe(host);
		return () => {
			observer.disconnect();
			viewportObserver?.disconnect();
		};
	}, [
		viewportHeight,
		repeatWhileVisible,
	]);

	useEffect(() => {
		if (!repeatWhileVisible || (inViewport && documentVisible)) return;
		visit.current = "new";
		setState((current) =>
			current.animation === undefined
				? current
				: {
						run: current.run + 1,
					},
		);
	}, [
		repeatWhileVisible,
		inViewport,
		documentVisible,
	]);

	useEffect(() => {
		const continuing = repeatWhileVisible && visit.current === "admitted";
		if (!(continuing ? inViewport : visible)) {
			if (!repeatWhileVisible || !inViewport) visit.current = "new";
			return;
		}
		if (
			viewportHeight === 0 ||
			!documentVisible ||
			state.animation !== undefined ||
			(visit.current === "admitted" && !repeatWhileVisible) ||
			visit.current === "failed"
		)
			return;
		let cancelled = false;
		const animation =
			animations[Math.floor(Math.random() * animations.length)] ?? animations[0];
		void Promise.all(
			animation.sources.map((source) => {
				const image = new Image();
				image.src = window.matchMedia(mobileMediaQuery).matches
					? readMobileArtworkSourceFn(source)
					: source;
				return image.decode();
			}),
		).then(
			() => {
				if (cancelled) return;
				const bounds = hostRef.current?.getBoundingClientRect();
				if (bounds === undefined) return;
				const overlap =
					Math.min(bounds.bottom, window.innerHeight * (continuing ? 1 : 0.8)) -
					Math.max(bounds.top, window.innerHeight * (continuing ? 0 : 0.2));
				// Loading cannot start a scene at the screen edge before the observer catches up.
				if (
					overlap <= 0 ||
					(!continuing && overlap < bounds.height * 0.5) ||
					document.visibilityState !== "visible"
				)
					return;
				visit.current = "admitted";
				setState((current) => ({
					...current,
					animation,
				}));
			},
			(cause) => {
				if (cancelled) return;
				console.error("Could not load the edge easter egg", cause);
				// Failed decoding consumes this visit instead of retrying in an ambient loop.
				visit.current = "failed";
			},
		);
		return () => {
			cancelled = true;
		};
	}, [
		animations,
		visible,
		documentVisible,
		viewportHeight,
		state.animation,
		repeatWhileVisible,
		inViewport,
	]);

	const finishFn = useCallback(() => {
		setState((current) =>
			current.animation !== undefined && current.run === state.run
				? {
						run: current.run + 1,
					}
				: current,
		);
	}, [
		state.run,
	]);

	return (
		<div
			ref={hostRef}
			className="edge-easter-egg"
			{...readDataUiFn({
				dataUi: "EdgeEasterEggPool",
				state: {
					row,
					playing: state.animation !== undefined,
				},
			})}
		>
			{Scene !== undefined && (
				<Scene
					key={state.run}
					finishFn={finishFn}
				/>
			)}
		</div>
	);
}
