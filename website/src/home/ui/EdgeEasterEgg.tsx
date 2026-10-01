import { useInView } from "motion/react";
import { type ReactNode, useEffect, useRef, useState } from "react";

const wolfSources = [
	"/media/world/wolf.png",
	"/media/world/sheep.png",
	"/media/world/well-fed-wolf.png",
];

interface Props {
	readonly sources: readonly string[];
	readonly children: ReactNode;
	readonly entryViewportInset?: number;
}

/** The section edge owns admission; the small scene owns its animation sequence. */
export function EdgeEasterEgg({ sources, children, entryViewportInset = 0 }: Props) {
	const hostRef = useRef<HTMLDivElement>(null);
	const [viewportHeight, setViewportHeight] = useState(() =>
		typeof window === "undefined" ? 0 : window.innerHeight,
	);
	const visible = useInView(hostRef, {
		amount: 0.5,
		// IntersectionObserver percentage margins use width, so viewport height needs pixels.
		margin: `0px 0px ${-viewportHeight * entryViewportInset}px 0px`,
	});
	useEffect(() => {
		if (entryViewportInset === 0) return;
		const resizeFn = () => setViewportHeight(window.innerHeight);
		window.addEventListener("resize", resizeFn);
		return () => window.removeEventListener("resize", resizeFn);
	}, [
		entryViewportInset,
	]);
	const [ready, setReady] = useState(false);
	const [started, setStarted] = useState(false);
	useEffect(() => {
		let cancelled = false;
		Promise.all(
			sources.map((source) => {
				const image = new Image();
				image.src = source;
				return image.decode();
			}),
		)
			.then(() => {
				if (!cancelled) setReady(true);
			})
			.catch((error: unknown) => {
				console.error("Could not load the edge easter egg", error);
			});
		return () => {
			cancelled = true;
		};
	}, [
		sources,
	]);
	useEffect(() => {
		// Visibility admits once; leaving the viewport never pauses or replays the sequence.
		if (ready && visible) setStarted(true);
	}, [
		ready,
		visible,
	]);
	return (
		<div
			ref={hostRef}
			className="edge-easter-egg"
			data-ui="EdgeEasterEgg"
			data-ui-playing={started}
		>
			{children}
		</div>
	);
}

export function WolfChase() {
	return (
		<EdgeEasterEgg sources={wolfSources}>
			<div className="edge-chase-track">
				<div className="edge-chase-wolf">
					<img
						src={wolfSources[0]}
						width="1254"
						height="1254"
						alt=""
					/>
				</div>
				<div className="edge-chase-sheep">
					<img
						src={wolfSources[1]}
						width="1254"
						height="1254"
						alt=""
					/>
				</div>
				<img
					className="edge-chase-fed"
					src={wolfSources[2]}
					width="1254"
					height="1254"
					alt=""
				/>
				<div className="edge-chase-returning">
					<img
						src={wolfSources[0]}
						width="1254"
						height="1254"
						alt=""
					/>
				</div>
			</div>
		</EdgeEasterEgg>
	);
}
