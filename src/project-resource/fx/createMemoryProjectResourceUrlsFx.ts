import { Effect } from "effect";

import type { ResourceSchema } from "~/game-config-resource/schema/ResourceSchema";
import type { MemoryProjectResource } from "~/project-resource/type/MemoryProjectResource";
import type { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace createMemoryProjectResourceUrlsFx {
	export interface Props {
		/** Returns an admitted, immutable repository snapshot, including exact resource versions. */
		readonly readResourcesFn: () => ReadonlyArray<MemoryProjectResource>;
		readonly createObjectUrlFn: (resource: ResourceSchema.Type) => string;
		readonly revokeObjectUrlFn: (url: string) => void;
	}
}

interface ResourceUrlLease {
	readonly url: MediaUrl;
	readonly owned: boolean;
	consumers: number;
}

const readIdentityKeyFn = ({
	projectId,
	resourceUid,
	version,
	body,
	download,
}: ProjectResourceUrls.Identity) =>
	JSON.stringify([
		projectId,
		resourceUid,
		version,
		body,
		download,
	]);

/** Pins admitted memory identities and lazily shares binary URLs until their final consumer closes. */
export const createMemoryProjectResourceUrlsFx = Effect.fn("createMemoryProjectResourceUrlsFx")(
	({
		readResourcesFn,
		createObjectUrlFn,
		revokeObjectUrlFn,
	}: createMemoryProjectResourceUrlsFx.Props) =>
		Effect.sync(() => {
			const urls = new Map<string, ResourceUrlLease>();
			const openSessionFx = Effect.acquireRelease(
				Effect.sync(() => {
					const sources = new Map<string, MemoryProjectResource["source"]>();
					for (const entry of readResourcesFn()) {
						const key = readIdentityKeyFn(entry.identity);
						if (sources.has(key))
							throw new Error(
								`Memory resource identity ${key} is admitted more than once.`,
							);
						sources.set(key, entry.source);
						if (entry.pack !== undefined && entry.packVersion !== undefined)
							sources.set(
								readIdentityKeyFn({
									...entry.identity,
									version: entry.packVersion,
									body: "pack",
								}),
								entry.pack,
							);
					}
					const leased = new Map<string, ResourceUrlLease>();
					let closed = false;
					const session: ProjectResourceUrls.Session = {
						readUrlFn: (identity) => {
							if (closed) throw new Error("Memory resource URL session has closed.");
							const key = readIdentityKeyFn(identity);
							const source = sources.get(
								readIdentityKeyFn({
									...identity,
									download: undefined,
								}),
							);
							if (source === undefined)
								throw new Error(`Memory resource identity ${key} is not admitted.`);
							if ("path" in source)
								throw new Error(
									"Native resource paths require the native media capability.",
								);
							const current = leased.get(key);
							if (current !== undefined) return current.url;
							let lease = urls.get(key);
							if (lease === undefined) {
								const owned = "resource" in source;
								let url: MediaUrl;
								if (owned) url = createObjectUrlFn(source.resource);
								else
									url = identity.download
										? (source.download ?? source.url)
										: source.url;
								if (typeof url === "string" && url.length === 0)
									throw new Error(
										`Memory resource identity ${key} has an empty URL.`,
									);
								lease = {
									url,
									owned,
									consumers: 0,
								};
								urls.set(key, lease);
							}
							lease.consumers += 1;
							leased.set(key, lease);
							return lease.url;
						},
					};
					return {
						session,
						closeFn: () => {
							closed = true;
							for (const [key, lease] of leased) {
								lease.consumers -= 1;
								if (lease.consumers !== 0) continue;
								urls.delete(key);
								if (lease.owned && typeof lease.url === "string")
									revokeObjectUrlFn(lease.url);
							}
							leased.clear();
							sources.clear();
						},
					};
				}),
				(lease) => Effect.sync(lease.closeFn),
			).pipe(Effect.map(({ session }) => session));
			return {
				openSessionFx,
			} satisfies ProjectResourceUrls;
		}),
);
