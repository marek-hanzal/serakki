import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import {
	createContext,
	type PropsWithChildren,
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import { Effect, Exit, Scope } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";

type ResourceUrlListener = () => void;

interface ResourceUrlStore {
	readonly readFn: (resourceUid: string) => string | undefined;
	readonly subscribeFn: (resourceUid: string, listenerFn: ResourceUrlListener) => () => void;
	readonly syncFn: (
		resources: ProjectPayloadSchema.Type["resources"],
		session: ProjectResourceUrls.Session,
	) => void;
	readonly disposeFn: () => void;
}

const ResourceUrlContext = createContext<ResourceUrlStore | undefined>(undefined);
const emptyResourceUrls: ReadonlyMap<string, string> = new Map();

const ResourceUrlProvider = ({
	children,
	resources,
	projectId,
}: PropsWithChildren<{
	readonly projectId: string;
	readonly resources: ProjectPayloadSchema.Type["resources"];
}>) => {
	const storeRef = useRef<ResourceUrlStore | undefined>(undefined);
	if (storeRef.current === undefined) {
		let resourcesById = new Map<string, ProjectResourceSchema.Type>();
		const urls = new Map<
			string,
			{
				readonly url: string;
				readonly version: string;
			}
		>();
		let session: ProjectResourceUrls.Session | undefined;
		const listenersById = new Map<string, Set<ResourceUrlListener>>();
		const createUrlFn = (resource: ProjectResourceSchema.Type) => {
			if (session === undefined) return;
			const url = session.readUrlFn({
				projectId,
				resourceUid: resource.uid,
				version: resource.version,
			});
			urls.set(resource.uid, {
				url,
				version: resource.version,
			});
			return url;
		};
		storeRef.current = {
			readFn: (resourceUid) => urls.get(resourceUid)?.url,
			subscribeFn: (resourceUid, listenerFn) => {
				let listeners = listenersById.get(resourceUid);
				if (listeners === undefined) {
					listeners = new Set();
					listenersById.set(resourceUid, listeners);
				}
				listeners.add(listenerFn);
				if (!urls.has(resourceUid)) {
					const resource = resourcesById.get(resourceUid);
					if (resource !== undefined) createUrlFn(resource);
				}
				return () => {
					const currentListeners = listenersById.get(resourceUid);
					currentListeners?.delete(listenerFn);
					if (currentListeners !== undefined && currentListeners.size > 0) return;
					listenersById.delete(resourceUid);
					urls.delete(resourceUid);
				};
			},
			syncFn: (nextResources, nextSession) => {
				session = nextSession;
				resourcesById = new Map(
					nextResources.map((resource) => [
						resource.uid,
						resource,
					]),
				);
				const changedListeners = new Set<ResourceUrlListener>();
				for (const [resourceUid, listeners] of listenersById) {
					const resource = resourcesById.get(resourceUid);
					const url = urls.get(resourceUid);
					if (resource === undefined) {
						if (url === undefined) continue;
						urls.delete(resourceUid);
						for (const listenerFn of listeners) changedListeners.add(listenerFn);
						continue;
					}
					if (url === undefined) {
						createUrlFn(resource);
						for (const listenerFn of listeners) changedListeners.add(listenerFn);
						continue;
					}
					if (url.version === resource.version) continue;
					urls.delete(resourceUid);
					createUrlFn(resource);
					for (const listenerFn of listeners) changedListeners.add(listenerFn);
				}
				for (const listenerFn of changedListeners) listenerFn();
			},
			disposeFn: () => {
				session = undefined;
				urls.clear();
				listenersById.clear();
				resourcesById.clear();
			},
		};
	}
	const store = storeRef.current;
	const sessionRef = useRef<ProjectResourceUrls.Session | undefined>(undefined);
	useLayoutEffect(() => {
		const { scope, session } = RendererRuntime.runSync(
			Effect.gen(function* () {
				const resourceUrls = yield* ProjectResourceUrls;
				const scope = yield* Scope.make();
				const session = yield* resourceUrls.openSessionFx.pipe(
					Effect.provideService(Scope.Scope, scope),
					Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))),
				);
				return {
					scope,
					session,
				};
			}).pipe(Effect.uninterruptible),
		);
		sessionRef.current = session;
		return () => {
			sessionRef.current = undefined;
			store.disposeFn();
			RendererRuntime.runFork(Scope.close(scope, Exit.void));
		};
	}, [
		store,
	]);
	useLayoutEffect(() => {
		const session = sessionRef.current;
		if (session !== undefined) store.syncFn(resources, session);
	}, [
		resources,
		store,
	]);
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
