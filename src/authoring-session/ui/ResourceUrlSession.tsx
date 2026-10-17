import {
	createContext,
	type PropsWithChildren,
	useCallback,
	useContext,
	useMemo,
	useSyncExternalStore,
} from "react";

import type { createProjectResourceUrlStoreFx } from "~/authoring-session/fx/createProjectResourceUrlStoreFx";
import { useProjectResourceUrlStore } from "~/authoring-session/ui/useProjectResourceUrlStore";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

const ResourceUrlContext = createContext<createProjectResourceUrlStoreFx.Output | undefined>(
	undefined,
);
const emptyResourceUrls: ReadonlyMap<string, MediaUrl> = new Map();

const ResourceUrlProvider = ({
	children,
	...props
}: PropsWithChildren<useProjectResourceUrlStore.Props>) => {
	const store = useProjectResourceUrlStore(props);
	return <ResourceUrlContext value={store}>{children}</ResourceUrlContext>;
};

/** Keeps versioned file URLs stable so consumers share unchanged project resources. */
export const ProjectResourceUrlProvider = ({ children }: PropsWithChildren) => {
	const project = useEditorProject();
	return (
		<ResourceUrlProvider
			key={project.projectId}
			initialProject={project}
		>
			{children}
		</ResourceUrlProvider>
	);
};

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
