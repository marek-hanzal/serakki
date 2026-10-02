import "../style/ambient-motion.css";
import { useEffect, useRef } from "react";

/** Freeze decorative loops at their current phase while nobody can see them. */
export function useAmbientArtworkMotion(selector: string) {
	const hostRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const visibility = new Map<Element, boolean>();
		const syncFn = () => {
			for (const [target, visible] of visibility) {
				target.setAttribute(
					"data-ui-ambient-active",
					String(visible && document.visibilityState === "visible"),
				);
			}
		};
		const observer = new IntersectionObserver((entries) => {
			for (const entry of entries) visibility.set(entry.target, entry.isIntersecting);
			syncFn();
		});
		for (const target of host.querySelectorAll(selector)) {
			visibility.set(target, false);
			observer.observe(target);
		}
		syncFn();
		document.addEventListener("visibilitychange", syncFn);
		return () => {
			observer.disconnect();
			document.removeEventListener("visibilitychange", syncFn);
			for (const target of visibility.keys())
				target.removeAttribute("data-ui-ambient-active");
		};
	}, [
		selector,
	]);
	return hostRef;
}
