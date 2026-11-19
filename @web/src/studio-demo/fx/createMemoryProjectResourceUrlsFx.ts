import { Effect } from "effect";
import { match, P } from "ts-pattern";

import type { MemoryProjectResource } from "~studio/project-resource/type/MemoryProjectResource";
import type { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace createMemoryProjectResourceUrlsFx {
	export interface Props {
		readonly captureSourcesFn: (projectId: string) => MemoryProjectResource.ReadSourceFn;
		readonly createObjectUrlFn: (resource: MemoryProjectResource.DetachedBinary) => string;
		readonly revokeObjectUrlFn: (url: string) => void;
	}
}

interface ResourceUrlLease {
	readonly url: string;
	consumers: number;
}

const readIdentityKeyFn = ({
	projectId,
	resourceUid,
	version,
	body,
}: ProjectResourceUrls.Identity) =>
	JSON.stringify([
		"memory-resource",
		projectId,
		resourceUid,
		version,
		body,
	]);

const createBinaryUrlOwnerFn = ({
	createObjectUrlFn,
	revokeObjectUrlFn,
}: Pick<createMemoryProjectResourceUrlsFx.Props, "createObjectUrlFn" | "revokeObjectUrlFn">) => {
	const urls = new Map<string, ResourceUrlLease>();
	return (key: string, readResourceFn: () => MemoryProjectResource.DetachedBinary): MediaUrl => ({
		key,
		useFx: (consumeFx) =>
			Effect.acquireUseRelease(
				Effect.sync(() => {
					const current = urls.get(key);
					if (current !== undefined) {
						current.consumers++;
						return current;
					}
					const url = createObjectUrlFn(readResourceFn());
					if (url.length === 0)
						throw new Error(`Memory resource identity ${key} has an empty URL.`);
					const lease = {
						url,
						consumers: 1,
					};
					urls.set(key, lease);
					return lease;
				}),
				(lease) => consumeFx(lease.url),
				(lease) =>
					Effect.sync(() => {
						if (--lease.consumers !== 0) return;
						urls.delete(key);
						revokeObjectUrlFn(lease.url);
					}),
			),
	});
};

/** Admission pins identities; a resolved binary capability pins only its own body and leases its URL while in use. */
export const createMemoryProjectResourceUrlsFx = Effect.fn("createMemoryProjectResourceUrlsFx")(
	({ captureSourcesFn, ...objectUrls }: createMemoryProjectResourceUrlsFx.Props) =>
		Effect.sync(() => {
			const createBinaryUrlFn = createBinaryUrlOwnerFn(objectUrls);
			const openSessionFx = (projectId: string) =>
				Effect.acquireRelease(
					Effect.sync(() => {
						let readSourceFn: MemoryProjectResource.ReadSourceFn | undefined =
							captureSourcesFn(projectId);
						const admittedUrls = new Map<string, MediaUrl>();
						const session: ProjectResourceUrls.Session = {
							readUrlFn: (identity) => {
								if (readSourceFn === undefined)
									throw new Error("Memory resource URL session has closed.");
								const key = readIdentityKeyFn(identity);
								const admitted = admittedUrls.get(key);
								if (admitted !== undefined) return admitted;
								const url = match(readSourceFn(identity))
									.with(
										{
											url: P.select(),
										},
										(url) => url,
									)
									.with(
										{
											readResourceFn: P.select(),
										},
										(readResourceFn) => createBinaryUrlFn(key, readResourceFn),
									)
									.with(
										{
											path: P.string,
										},
										() => {
											throw new Error(
												"Native resource paths require the native media capability.",
											);
										},
									)
									.with(undefined, () => {
										throw new Error(
											`Memory resource identity ${key} is not admitted.`,
										);
									})
									.exhaustive();
								admittedUrls.set(key, url);
								return url;
							},
						};
						return {
							session,
							closeFn: () => {
								readSourceFn = undefined;
								admittedUrls.clear();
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
