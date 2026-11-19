import { ResourceUrlContext } from "~studio/authoring-session/ui/ResourceUrlContext";
import { useCallback, useContext, useSyncExternalStore } from "react";

/** Resolves one lazily acquired project-scoped resource URL. */
export const useResourceUrl = (resourceUid: number | undefined, body?: "pack") => {
	const store = useContext(ResourceUrlContext);
	const subscribeFn = useCallback(
		(listenerFn: () => void) =>
			store !== undefined && resourceUid !== undefined
				? store.subscribeFn(resourceUid, listenerFn, body)
				: () => {},
		[
			body,
			resourceUid,
			store,
		],
	);
	const readSnapshotFn = useCallback(
		() => (resourceUid === undefined ? undefined : store?.readFn(resourceUid, body)),
		[
			body,
			resourceUid,
			store,
		],
	);
	return useSyncExternalStore(subscribeFn, readSnapshotFn, readSnapshotFn);
};
