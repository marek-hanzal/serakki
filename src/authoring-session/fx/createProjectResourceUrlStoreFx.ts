import { Effect } from "effect";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import type { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";

export namespace createProjectResourceUrlStoreFx {
	export interface Output {
		readonly readFn: (resourceUid: string) => string | undefined;
		readonly subscribeFn: (resourceUid: string, listenerFn: () => void) => () => void;
		readonly syncFn: (
			resources: ProjectPayloadSchema.Type["resources"],
			session: ProjectResourceUrls.Session,
		) => void;
		readonly disposeFn: () => void;
	}
}

/** One project URL projection; leases and versions remain owned by its resource session. */
export const createProjectResourceUrlStoreFx = (projectId: string) =>
	Effect.sync((): createProjectResourceUrlStoreFx.Output => {
		let resourcesById = new Map<string, ProjectResourceSchema.Type>();
		const urls = new Map<
			string,
			{
				readonly url: string;
				readonly version: string;
			}
		>();
		let session: ProjectResourceUrls.Session | undefined;
		const listenersById = new Map<string, Set<() => void>>();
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
		return {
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
				const changedListeners = new Set<() => void>();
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
	});
