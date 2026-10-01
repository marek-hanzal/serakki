import { useEffect, useRef, useState, type RefObject } from "react";

export namespace useScrollArtworkController {
	export interface Rule {
		readonly landmarkRef: RefObject<HTMLElement | null>;
		readonly source: string;
	}

	export interface Props {
		readonly initialSource: string;
		readonly rules: readonly Rule[];
	}

	export interface Output {
		readonly hostRef: RefObject<HTMLDivElement | null>;
		readonly source: string;
		readonly previousSource?: string;
		readonly fading: boolean;
		readonly finishFadeFn: () => void;
	}
}

interface ArtworkState {
	readonly source: string;
	readonly previousSource?: string;
	readonly pending: readonly string[];
	readonly unseen: boolean;
	readonly fading: boolean;
}

/** Landmark entries enqueue changes; each applied variant stays until visibly presented. */
export function useScrollArtworkController({
	initialSource,
	rules,
}: useScrollArtworkController.Props): useScrollArtworkController.Output {
	const hostRef = useRef<HTMLDivElement>(null);
	const [visible, setVisible] = useState(false);
	const [enoughVisible, setEnoughVisible] = useState(false);
	const [documentVisible, setDocumentVisible] = useState(false);
	const [state, setState] = useState<ArtworkState>({
		source: initialSource,
		pending: [],
		unseen: false,
		fading: false,
	});
	useEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const visibilityFn = () => setDocumentVisible(document.visibilityState === "visible");
		visibilityFn();
		document.addEventListener("visibilitychange", visibilityFn);
		const artworkObserver = new IntersectionObserver(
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
		artworkObserver.observe(host);
		const landmarkObserver = new IntersectionObserver((entries) => {
			for (const entry of entries) {
				if (!entry.isIntersecting) continue;
				const rule = rules.find(
					(candidate) => candidate.landmarkRef.current === entry.target,
				);
				if (rule === undefined) continue;
				setState((current) => {
					const lastSource = current.pending.at(-1) ?? current.source;
					if (lastSource === rule.source) return current;
					return {
						...current,
						pending: [
							...current.pending,
							rule.source,
						],
					};
				});
			}
		});
		for (const rule of rules) {
			if (rule.landmarkRef.current !== null)
				landmarkObserver.observe(rule.landmarkRef.current);
		}
		return () => {
			artworkObserver.disconnect();
			landmarkObserver.disconnect();
			document.removeEventListener("visibilitychange", visibilityFn);
		};
	}, [
		rules,
	]);
	const nextSource = state.pending[0];
	useEffect(() => {
		if (nextSource === undefined || state.unseen || state.fading) return;
		let cancelled = false;
		const image = new Image();
		image.src = nextSource;
		void image.decode().then(
			() => {
				if (cancelled) return;
				setState((current) => ({
					source: nextSource,
					previousSource: visible && documentVisible ? current.source : undefined,
					pending: current.pending.slice(1),
					unseen: true,
					fading: visible && documentVisible,
				}));
			},
			(cause) => {
				if (cancelled) return;
				console.error("Scroll artwork failed to load.", cause);
				setState((current) => ({
					...current,
					pending: current.pending.slice(1),
				}));
			},
		);
		return () => {
			cancelled = true;
		};
	}, [
		nextSource,
		state.unseen,
		state.fading,
		visible,
		documentVisible,
	]);
	useEffect(() => {
		if (!state.unseen || state.fading || !enoughVisible || !documentVisible) return;
		// A committed image must reach a painted frame before the next queued change is admitted.
		let frame = requestAnimationFrame(() => {
			frame = requestAnimationFrame(() =>
				setState((current) => ({
					...current,
					unseen: false,
				})),
			);
		});
		return () => cancelAnimationFrame(frame);
	}, [
		state.source,
		state.unseen,
		state.fading,
		enoughVisible,
		documentVisible,
	]);
	return {
		hostRef,
		source: state.source,
		previousSource: state.previousSource,
		fading: state.fading,
		finishFadeFn: () =>
			setState((current) => ({
				...current,
				previousSource: undefined,
				fading: false,
			})),
	};
}
