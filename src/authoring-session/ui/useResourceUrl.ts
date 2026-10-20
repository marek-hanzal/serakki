import { ResourceUrlContext } from "~/authoring-session/ui/ResourceUrlContext";
import { useCallback, useContext, useSyncExternalStore } from "react";

/** Resolves one lazily acquired project-scoped resource URL. */
export const useResourceUrl = (resourceUid: string | undefined) => {
	const store = useContext(ResourceUrlContext);
	const subscribeFn = useCallback(
		(listenerFn: () => void) =>
			store !== undefined && resourceUid !== undefined
				? store.subscribeFn(resourceUid, listenerFn)
				: () => {},
		[
			resourceUid,
			store,
		],
	);
	const readSnapshotFn = useCallback(
		() => (resourceUid === undefined ? undefined : store?.readFn(resourceUid)),
		[
			resourceUid,
			store,
		],
	);
	return useSyncExternalStore(subscribeFn, readSnapshotFn, readSnapshotFn);
};
