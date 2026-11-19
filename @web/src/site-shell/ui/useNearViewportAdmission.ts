import { useEffect, useRef, useState } from "react";

/** Defers first acquisition; admission never retires an already running interaction. */
export function useNearViewportAdmission(enabled: boolean) {
	const hostRef = useRef<HTMLDivElement>(null);
	const [admitted, setAdmitted] = useState(false);
	useEffect(() => {
		const host = hostRef.current;
		if (!enabled || admitted || host === null) return;
		const admitFn = () => {
			if (document.visibilityState !== "visible") return;
			const bounds = host.getBoundingClientRect();
			if (!(bounds.width > 0 && bounds.height > 0)) return;
			const nearVertically = bounds.bottom >= -600 && bounds.top <= window.innerHeight + 600;
			const overlapsHorizontally = bounds.right > 0 && bounds.left < window.innerWidth;
			if (nearVertically && overlapsHorizontally) setAdmitted(true);
		};
		const observer = new IntersectionObserver(admitFn, {
			rootMargin: "600px 0px",
		});
		observer.observe(host);
		document.addEventListener("visibilitychange", admitFn);
		admitFn();
		return () => {
			observer.disconnect();
			document.removeEventListener("visibilitychange", admitFn);
		};
	}, [
		enabled,
		admitted,
	]);
	return {
		hostRef,
		admitted,
	};
}
