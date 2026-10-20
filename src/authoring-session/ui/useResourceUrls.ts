import { ResourceUrlContext } from "~/authoring-session/ui/ResourceUrlContext";
import { useCallback, useContext, useMemo, useSyncExternalStore } from "react";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

const emptyResourceUrls: ReadonlyMap<string, MediaUrl> = new Map();

/** Resolves only the project-scoped resource URLs requested by one mounted consumer. */
export const useResourceUrls = (resourceUids: ReadonlyArray<string>) => {
	const store = useContext(ResourceUrlContext);
	const requestedIds = useMemo(
		() => [
			...new Set(resourceUids),
		],
		[
			resourceUids,
		],
	);
	const subscribeFn = useCallback(
		(listenerFn: () => void) => {
			const releases = requestedIds.map((resourceUid) =>
				store?.subscribeFn(resourceUid, listenerFn),
			);
			return () => {
				for (const releaseFn of releases) releaseFn?.();
			};
		},
		[
			requestedIds,
			store,
		],
	);
	const readSnapshotFn = useMemo(() => {
		let snapshot = emptyResourceUrls;
		return () => {
			const receipts = store?.readSnapshotFn();
			const urls = new Map<string, MediaUrl>();
			for (const resourceUid of requestedIds) {
				const url = receipts?.get(resourceUid)?.url;
				if (url !== undefined) urls.set(resourceUid, url);
			}
			// useSyncExternalStore needs stable identity for an unchanged derived selection.
			if (
				urls.size === snapshot.size &&
				[
					...urls,
				].every(([uid, url]) => snapshot.get(uid) === url)
			)
				return snapshot;
			snapshot = urls;
			return snapshot;
		};
	}, [
		requestedIds,
		store,
	]);
	return useSyncExternalStore(subscribeFn, readSnapshotFn, readSnapshotFn);
};
