// long-file: 259 lines; one catalog search draft: debounce, rendered acknowledgement, history reconciliation and the admitted commit share one draft lifetime.
import { type ParsedLocation, useRouter } from "@tanstack/react-router";
import { Equal } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";

interface SearchDraft {
	readonly identity: string;
	readonly canActFn: () => boolean;
	readonly accepted: boolean;
	readonly sourceQuery: string;
	readonly value: string;
}

interface SearchCommit {
	readonly href: string;
	readonly draft: SearchDraft;
	readonly releaseFn: () => void;
}

// History parses JSON primitives too; compare the same string fallback the catalog routes admit.
const readHistoryQueryFn = (query: unknown): string => (typeof query === "string" ? query : "");

export namespace useStudioSearchDraft {
	export interface Props {
		readonly routeId: string;
		readonly projectId: string;
		readonly query: string;
		readonly canActFn: () => boolean;
	}
	export interface Output {
		readonly inputQuery: string;
		readonly changeFn: (value: string) => void;
	}
}

/** Holds input through debounce and rendered acknowledgement; Router owns filtering and links. */
export const useStudioSearchDraft = ({
	routeId,
	projectId,
	query,
	canActFn,
}: useStudioSearchDraft.Props): useStudioSearchDraft.Output => {
	const router = useRouter();
	const identity = JSON.stringify([
		routeId,
		projectId,
	]);
	const ownsLocationFn = useCallback(
		(location: ParsedLocation) =>
			router
				.matchRoutes(location)
				.some(
					(match) =>
						match.routeId === routeId &&
						"projectId" in match.params &&
						match.params.projectId === projectId,
				),
		[
			router,
			routeId,
			projectId,
		],
	);
	const [owner] = useState(() => AtomRef.make<SearchDraft | undefined>(undefined));
	const subscribeFn = useCallback(
		(notifyFn: () => void) => owner.subscribe(notifyFn),
		[
			owner,
		],
	);
	const readFn = useCallback(
		() => owner.value,
		[
			owner,
		],
	);
	const draft = useSyncExternalStore(subscribeFn, readFn, readFn);
	const commitRef = useRef<SearchCommit | undefined>(undefined);
	const retireCommitFn = useCallback(() => {
		commitRef.current?.releaseFn();
		commitRef.current = undefined;
	}, []);

	useLayoutEffect(
		() => () => {
			retireCommitFn();
			const current = owner.value;
			// Retired controls drop only uncommitted input; accepted history still awaits acknowledgement.
			if (current !== undefined && !current.accepted && !current.canActFn())
				owner.set(undefined);
		},
		[
			canActFn,
			owner,
			retireCommitFn,
		],
	);

	useLayoutEffect(() => {
		const stopHistoryFn = router.history.subscribe(({ location, action }) => {
			const current = owner.value;
			if (current === undefined) return;
			const commit = commitRef.current;
			if (
				action.type === "REPLACE" &&
				location.href === commit?.href &&
				current === commit.draft
			) {
				retireCommitFn();
				owner.set(
					Equal.byReference({
						...current,
						accepted: true,
					}),
				);
				return;
			}
			const next = router.parseLocation(location);
			if (
				action.type !== "REPLACE" ||
				!ownsLocationFn(next) ||
				readHistoryQueryFn(next.search.query) !==
					(current.accepted ? current.value : current.sourceQuery)
			) {
				retireCommitFn();
				owner.set(undefined);
			} else if (commit !== undefined) {
				// A filter changed while admission waited; rebuild from its accepted parameters.
				retireCommitFn();
				// A new generation must notify even though its text and baseline are equal.
				owner.set(
					Equal.byReference({
						...current,
					}),
				);
			}
		});
		return () => {
			stopHistoryFn();
			retireCommitFn();
			owner.set(undefined);
		};
	}, [
		identity,
		owner,
		router,
		retireCommitFn,
		ownsLocationFn,
	]);

	useLayoutEffect(() => {
		// History acceptance precedes rendered matches when a loader waits; retain the input until acknowledgement.
		if (draft?.accepted && draft.value === query) owner.set(undefined);
	}, [
		draft,
		query,
		owner,
	]);

	useEffect(() => {
		if (
			draft === undefined ||
			draft.identity !== identity ||
			draft.accepted ||
			!draft.canActFn()
		)
			return;
		let active = true;
		const publishFn = () => {
			if (!active || !draft.canActFn() || owner.value !== draft) return;
			const origin = router.history.location;
			const source = router.parseLocation(origin);
			if (
				!ownsLocationFn(source) ||
				readHistoryQueryFn(source.search.query) !== draft.sourceQuery
			) {
				owner.set(undefined);
				return;
			}
			const target = router.buildLocation({
				to: ".",
				search: (current: Record<string, unknown>) => ({
					...current,
					query: draft.value,
				}),
				hash: true,
				state: true,
			});
			// History awaits existing guards. Its captured blocker list must still reject retired input.
			const releaseFn = router.history.block({
				enableBeforeUnload: false,
				blockerFn: ({ nextLocation }) =>
					nextLocation.href === target.publicHref &&
					(!active ||
						!draft.canActFn() ||
						owner.value !== draft ||
						router.history.location !== origin),
			});
			commitRef.current = {
				href: target.publicHref,
				draft,
				releaseFn,
			};
			void router
				.commitLocation({
					...target,
					replace: true,
				})
				.catch(() => undefined);
		};
		const timer = draft.value === "" ? undefined : setTimeout(publishFn, 250);
		if (draft.value === "") publishFn();
		return () => {
			active = false;
			clearTimeout(timer);
			if (commitRef.current?.draft === draft) retireCommitFn();
		};
	}, [
		draft,
		identity,
		canActFn,
		owner,
		router,
		retireCommitFn,
		ownsLocationFn,
	]);

	return {
		inputQuery: draft?.identity === identity ? draft.value : query,
		changeFn: (value) => {
			if (!canActFn()) return;
			retireCommitFn();
			const source = router.parseLocation(router.history.location);
			if (!ownsLocationFn(source)) return;
			const sourceQuery = readHistoryQueryFn(source.search.query);
			if (value === sourceQuery && value === query) {
				owner.set(undefined);
				return;
			}
			owner.set(
				Equal.byReference({
					identity,
					canActFn,
					accepted: value === sourceQuery,
					sourceQuery,
					value,
				}),
			);
		},
	};
};
