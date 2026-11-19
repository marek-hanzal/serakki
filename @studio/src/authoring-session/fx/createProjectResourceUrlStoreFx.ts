import type { z } from "zod";
import { type Context, Effect, Exit, type Scope } from "effect";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace createProjectResourceUrlStoreFx {
	export interface Props {
		readonly registry: AtomRegistry.AtomRegistry;
		readonly initialProject: ProjectPayloadSchema.Type;
	}

	export interface Receipt {
		readonly url: MediaUrl;
		readonly version: string;
	}

	export interface Output {
		readonly readFn: (resourceUid: number, body?: "pack") => MediaUrl | undefined;
		readonly subscribeFn: (
			resourceUid: number,
			listenerFn: () => void,
			body?: "pack",
		) => () => void;
		readonly mountFx: Effect.Effect<void, never, Scope.Scope | ProjectResourceUrls>;
	}
}

interface MountedResourceUrls {
	readonly context: Context.Context<never>;
	readonly resourceUrls: ProjectResourceUrls;
}

/** Acquired URL receipts are local; resource descriptors always come from the canonical Atom. */
export const createProjectResourceUrlStoreFx = ({
	registry,
	initialProject,
}: createProjectResourceUrlStoreFx.Props) =>
	Effect.sync((): createProjectResourceUrlStoreFx.Output => {
		const projectAtom = StudioProjectAtom(initialProject.projectId);
		const urls = new Map<string, createProjectResourceUrlStoreFx.Receipt>();
		let snapshot: Exit.Exit<void> = Exit.void;
		let indexedResources: readonly z.infer<typeof ResourceProjectionSchema>[] | undefined;
		let resourcesById: ReadonlyMap<
			number,
			z.infer<typeof ResourceProjectionSchema>
		> = new Map();
		const listenersById = new Map<
			string,
			{
				readonly resourceUid: number;
				readonly body?: "pack";
				readonly subscriptions: Set<{
					readonly notifyFn: () => void;
				}>;
			}
		>();
		let mounted: MountedResourceUrls | undefined;
		const reconcileFx = (owner: MountedResourceUrls, keys: Iterable<string>) =>
			Effect.gen(function* () {
				const changes = new Map<
					string,
					createProjectResourceUrlStoreFx.Receipt | undefined
				>();
				const resources = (registry.get(projectAtom) ?? initialProject).resources;
				if (resources !== indexedResources) {
					resourcesById = new Map(
						resources.map((resource) => [
							resource.uid,
							resource,
						]),
					);
					indexedResources = resources;
				}
				let session: ProjectResourceUrls.Session | undefined;
				for (const key of keys) {
					const request = listenersById.get(key);
					if (request === undefined) continue;
					const { resourceUid, body } = request;
					const resource = resourcesById.get(resourceUid);
					const previous = urls.get(key);
					const version = body === "pack" ? resource?.pack?.version : resource?.version;
					if (version === undefined) {
						if (previous === undefined) continue;
						changes.set(key, undefined);
					} else {
						if (previous?.version === version) continue;
						session ??= yield* owner.resourceUrls.openSessionFx(
							initialProject.projectId,
						);
						const url = session.readUrlFn({
							projectId: initialProject.projectId,
							resourceUid,
							version,
							body,
						});
						changes.set(key, {
							url,
							version,
						});
					}
				}
				return changes;
			}).pipe(Effect.scoped);
		// Stage receipts before publication so a failed admission cannot expose a partial update.
		const reconcileFn = (
			owner: MountedResourceUrls,
			keys: Iterable<string> = listenersById.keys(),
		) => {
			if (mounted !== owner || listenersById.size === 0 || Exit.isFailure(snapshot)) return;
			const settled = Effect.runSyncExitWith(owner.context)(reconcileFx(owner, keys));
			const changedListeners = new Set<() => void>();
			if (Exit.isFailure(settled)) {
				snapshot = settled;
				for (const { subscriptions } of listenersById.values())
					for (const listener of subscriptions) changedListeners.add(listener.notifyFn);
			} else {
				for (const [key, receipt] of settled.value) {
					if (receipt === undefined) urls.delete(key);
					else urls.set(key, receipt);
					for (const listener of listenersById.get(key)?.subscriptions ?? [])
						changedListeners.add(listener.notifyFn);
				}
			}
			for (const listenerFn of changedListeners) listenerFn();
		};
		const readSnapshotFn = () => {
			if (Exit.isFailure(snapshot)) throw snapshot.cause;
			return urls;
		};
		return {
			readFn: (resourceUid, body) =>
				readSnapshotFn().get(
					JSON.stringify([
						resourceUid,
						body,
					]),
				)?.url,
			subscribeFn: (resourceUid, listenerFn, body) => {
				const key = JSON.stringify([
					resourceUid,
					body,
				]);
				let request = listenersById.get(key);
				if (request === undefined) {
					request = {
						resourceUid,
						body,
						subscriptions: new Set(),
					};
					listenersById.set(key, request);
				}
				const { subscriptions } = request;
				// Each subscription has its own receipt, including repeated callback identities.
				const subscription = {
					notifyFn: listenerFn,
				};
				subscriptions.add(subscription);
				if (mounted !== undefined)
					reconcileFn(mounted, [
						key,
					]);
				return () => {
					subscriptions.delete(subscription);
					if (subscriptions.size > 0 || listenersById.get(key) !== request) return;
					listenersById.delete(key);
					urls.delete(key);
				};
			},
			mountFx: Effect.gen(function* () {
				const context = yield* Effect.context<never>();
				const resourceUrls = yield* ProjectResourceUrls;
				const owner: MountedResourceUrls = {
					context,
					resourceUrls,
				};
				let unsubscribeFn: (() => void) | undefined;
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => {
						unsubscribeFn?.();
						if (mounted !== owner) return;
						mounted = undefined;
						listenersById.clear();
						urls.clear();
						snapshot = Exit.void;
						indexedResources = undefined;
						resourcesById = new Map();
					}),
				);
				mounted = owner;
				unsubscribeFn = registry.subscribe(projectAtom, () => {
					if (
						(registry.get(projectAtom) ?? initialProject).resources !== indexedResources
					)
						reconcileFn(owner);
				});
				reconcileFn(owner);
			}).pipe(Effect.uninterruptible),
		};
	});
