import { type RefObject, useEffect, useRef, useState } from "react";
import "./reveal-entry.css";

export namespace useRevealEntry {
	export interface Output {
		/** The section's collection; its entry cards carry `data-ui-entry-uid`. */
		readonly containerRef: RefObject<HTMLDivElement | null>;
		/** The entry this arrival revealed; its card projects `data-ui-revealed`. */
		readonly revealedUid: number | undefined;
	}
}

/**
 * Reveals the collection entry an Edit return names: centers its card in the View's scroll
 * container and pulses it, once per arrival. A missing entry, such as a discarded new one, is left
 * alone. The reveal waits a frame because the router resets the View scroll when it reports the
 * arrival rendered.
 */
export const useRevealEntry = (entryUid: number | undefined): useRevealEntry.Output => {
	const containerRef = useRef<HTMLDivElement>(null);
	const [revealedUid, setRevealedUidFn] = useState<number>();
	useEffect(() => {
		if (entryUid === undefined) return;
		const frame = requestAnimationFrame(() => {
			const card = containerRef.current?.querySelector(`[data-ui-entry-uid="${entryUid}"]`);
			if (card === null || card === undefined) return;
			card.scrollIntoView({
				behavior: "smooth",
				block: "center",
			});
			setRevealedUidFn(entryUid);
		});
		return () => cancelAnimationFrame(frame);
	}, [
		entryUid,
	]);
	return {
		containerRef,
		revealedUid,
	};
};
