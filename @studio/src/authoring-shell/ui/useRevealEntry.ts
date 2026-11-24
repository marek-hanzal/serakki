import { useMatch, useRouter } from "@tanstack/react-router";
import { type RefObject, useEffect, useRef, useState } from "react";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioCatalogNavigation } from "~studio/authoring-shell/ui/useStudioCatalogNavigation";
import "./reveal-entry.css";

export namespace useRevealEntry {
	export interface Output {
		/** The View's entry container; entry cards carry `data-ui-entry-uid`. */
		readonly containerRef: RefObject<HTMLDivElement | null>;
		/** The entry the latest Edit return named; its card projects `data-ui-revealed`. */
		readonly revealedUid: number | undefined;
		/** Counts consumed reveals, so a one-shot consumer tells a repeated reveal of one entry apart. */
		readonly revealCount: number;
	}
}

/**
 * Consumes the `entryUid` search key of the View route rendering it once: names the entry the Edit
 * return left open, centers and pulses its card when the View has one, and replaces the location
 * without the key so history never replays the reveal. A missing entry, such as a discarded new
 * one, shows nothing. The reveal waits a frame because the router resets the View scroll when it
 * reports the arrival rendered; the replacement keeps that scroll.
 */
export const useRevealEntry = (): useRevealEntry.Output => {
	const router = useRouter();
	const { projectId } = useStudioProject();
	const { routeId } = useMatch({
		strict: false,
	});
	const { routeParams, entryUid } = useMatch({
		strict: false,
		select: ({ params, search }) => ({
			routeParams: Object.fromEntries(
				Object.entries(params).filter(
					(
						entry,
					): entry is [
						string,
						string | number,
					] => entry[0] !== "projectId" && entry[1] !== undefined,
				),
			),
			entryUid: IdSchema.safeParse(Reflect.get(search, "entryUid")).data,
		}),
		structuralSharing: true,
	});
	const { replaceFn } = useStudioCatalogNavigation({
		routeId,
		projectId,
		routeParams,
	});
	const containerRef = useRef<HTMLDivElement>(null);
	const [revealed, setRevealedFn] = useState<{
		readonly uid?: number;
		readonly count: number;
	}>({
		count: 0,
	});
	// The key stays in the location until its replacement lands; re-renders before then must not replay it.
	const consumedRef = useRef(false);
	useEffect(() => {
		if (entryUid === undefined) {
			consumedRef.current = false;
			return;
		}
		if (consumedRef.current) return;
		const frame = requestAnimationFrame(() => {
			consumedRef.current = true;
			setRevealedFn(({ count }) => ({
				uid: entryUid,
				count: count + 1,
			}));
			containerRef.current
				?.querySelector(`[data-ui-entry-uid="${entryUid}"]`)
				?.scrollIntoView({
					behavior: "smooth",
					block: "center",
				});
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
		revealedUid: revealed.uid,
		revealCount: revealed.count,
	};
};
