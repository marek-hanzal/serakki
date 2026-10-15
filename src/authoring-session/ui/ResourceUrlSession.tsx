import {
	createContext,
	type PropsWithChildren,
	useContext,
	useLayoutEffect,
	useMemo,
	useState,
} from "react";

import type { createProjectResourceUrlStoreFx } from "~/authoring-session/fx/createProjectResourceUrlStoreFx";
import { useProjectResourceUrlStore } from "~/authoring-session/ui/useProjectResourceUrlStore";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";

const ResourceUrlContext = createContext<createProjectResourceUrlStoreFx.Output | undefined>(
	undefined,
);
const emptyResourceUrls: ReadonlyMap<string, string> = new Map();

const ResourceUrlProvider = ({
	children,
	...props
}: PropsWithChildren<useProjectResourceUrlStore.Props>) => {
	const store = useProjectResourceUrlStore(props);
	return <ResourceUrlContext value={store}>{children}</ResourceUrlContext>;
};

/** Keeps versioned file URLs stable so consumers share unchanged project resources. */
export const ProjectResourceUrlProvider = ({ children }: PropsWithChildren) => {
	const { resources, projectId } = useEditorProject();
	return (
		<ResourceUrlProvider
			key={projectId}
			projectId={projectId}
			resources={resources}
		>
			{children}
		</ResourceUrlProvider>
	);
};

/** Resolves one lazily acquired project-scoped resource URL. */
export const useResourceUrl = (resourceUid: string | undefined) => {
	const store = useContext(ResourceUrlContext);
	const [url, setUrlFn] = useState<string>();
	useLayoutEffect(() => {
		if (store === undefined || resourceUid === undefined) {
			setUrlFn(undefined);
			return;
		}
		const updateFn = () => setUrlFn(store.readFn(resourceUid));
		const releaseFn = store.subscribeFn(resourceUid, updateFn);
		updateFn();
		return releaseFn;
	}, [
		resourceUid,
		store,
	]);
	return url;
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
	const [snapshot, setSnapshotFn] = useState<{
		readonly ids: ReadonlyArray<string>;
		readonly urls: ReadonlyMap<string, string>;
	}>({
		ids: requestedIds,
		urls: emptyResourceUrls,
	});
	useLayoutEffect(() => {
		if (store === undefined || requestedIds.length === 0) {
			setSnapshotFn({
				ids: requestedIds,
				urls: emptyResourceUrls,
			});
			return;
		}
		let active = true;
		const updateFn = () => {
			if (!active) return;
			const urls = new Map<string, string>();
			for (const resourceUid of requestedIds) {
				const url = store.readFn(resourceUid);
				if (url !== undefined) urls.set(resourceUid, url);
			}
			setSnapshotFn({
				ids: requestedIds,
				urls,
			});
		};
		const releases = requestedIds.map((resourceUid) =>
			store.subscribeFn(resourceUid, updateFn),
		);
		updateFn();
		return () => {
			active = false;
			for (const releaseFn of releases) releaseFn();
		};
	}, [
		requestedIds,
		store,
	]);
	// Retained requests keep their published version while the subscription set changes.
	return useMemo(() => {
		if (snapshot.ids === requestedIds) return snapshot.urls;
		const urls = new Map<string, string>();
		for (const resourceUid of requestedIds) {
			const url = snapshot.urls.get(resourceUid);
			if (url !== undefined) urls.set(resourceUid, url);
		}
		return urls;
	}, [
		requestedIds,
		snapshot,
	]);
};
