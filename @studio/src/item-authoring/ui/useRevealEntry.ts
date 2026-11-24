import { getRouteApi, useRouter } from "@tanstack/react-router";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioCatalogNavigation } from "~studio/authoring-shell/ui/useStudioCatalogNavigation";
import "./reveal-entry.css";

const route = getRouteApi("/_app/studio/$projectId/items/$itemUid/detail/$sectionId");

export namespace useRevealEntry {
	export interface Output {
		/** The section's collection; its entry cards carry `data-ui-entry-uid`. */
		readonly containerRef: RefObject<HTMLDivElement | null>;
		/** The entry this View visit revealed; its card projects `data-ui-revealed`. */
		readonly revealedUid: number | undefined;
	}
}

/**
 * Consumes the View's `entryUid` once: centers the named card in the View's scroll container,
 * pulses it, and replaces the location without the key so history never replays the reveal. A
 * missing entry, such as a discarded new one, is left alone. The reveal waits a frame because the
 * router resets the View scroll when it reports the arrival rendered; the replacement keeps that
 * scroll.
 */
export const useRevealEntry = (): useRevealEntry.Output => {
	const router = useRouter();
	const { projectId } = useStudioProject();
	const { itemUid, sectionId } = route.useParams();
	const { entryUid } = route.useSearch();
	const routeParams = useMemo(
		() => ({
			itemUid,
			sectionId,
		}),
		[
			itemUid,
			sectionId,
		],
	);
	const { replaceFn } = useStudioCatalogNavigation({
		routeId: "/_app/studio/$projectId/items/$itemUid/detail/$sectionId",
		projectId,
		routeParams,
	});
	const containerRef = useRef<HTMLDivElement>(null);
	const [revealedUid, setRevealedUidFn] = useState<number>();
	// The key stays in the location until its replacement lands; re-renders before then must not replay it.
	const consumedRef = useRef(false);
	useEffect(() => {
		if (entryUid === undefined || consumedRef.current) return;
		const frame = requestAnimationFrame(() => {
			consumedRef.current = true;
			const card = containerRef.current?.querySelector(`[data-ui-entry-uid="${entryUid}"]`);
			if (card !== null && card !== undefined) {
				card.scrollIntoView({
					behavior: "smooth",
					block: "center",
				});
				setRevealedUidFn(entryUid);
			}
			replaceFn(() => ({
				...router.buildLocation({
					to: ".",
					search: (current: Record<string, unknown>) => ({
						...current,
						entryUid: undefined,
					}),
				}),
				resetScroll: false,
			}));
		});
		return () => cancelAnimationFrame(frame);
	}, [
		entryUid,
		replaceFn,
		router,
	]);
	return {
		containerRef,
		revealedUid,
	};
};
