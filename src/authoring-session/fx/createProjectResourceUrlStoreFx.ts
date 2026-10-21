import { type Context, Effect, Exit, Scope } from "effect";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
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
		readonly readFn: (resourceUid: string) => MediaUrl | undefined;
		readonly readSnapshotFn: () => ReadonlyMap<string, Receipt>;
		readonly subscribeFn: (resourceUid: string, listenerFn: () => void) => () => void;
		readonly mountFx: Effect.Effect<void, never, Scope.Scope | ProjectResourceUrls>;
	}
}

interface MountedResourceUrls {
	readonly context: Context.Context<never>;
	readonly scope: Scope.Closeable;
	readonly resourceUrls: ProjectResourceUrls;
	admission?: {
		readonly resources: ProjectPayloadSchema.Type["resources"];
		readonly session: ProjectResourceUrls.Session;
	};
}

/** Acquired URL receipts are local; resource descriptors always come from the canonical Atom. */
export const createProjectResourceUrlStoreFx = ({
	registry,
	initialProject,
}: createProjectResourceUrlStoreFx.Props) =>
	Effect.sync((): createProjectResourceUrlStoreFx.Output => {
		const projectAtom = StudioProjectAtom(initialProject.projectId);
		let snapshot: Exit.Exit<ReadonlyMap<string, createProjectResourceUrlStoreFx.Receipt>> =
			Exit.succeed(new Map());
		const listenersById = new Map<
			string,
			Set<{
				readonly notifyFn: () => void;
			}>
		>();
		let mounted: MountedResourceUrls | undefined;
		const reconcileFx = (
			owner: MountedResourceUrls,
			urls: ReadonlyMap<string, createProjectResourceUrlStoreFx.Receipt>,
		) =>
			Effect.gen(function* () {
				const resources = (registry.get(projectAtom) ?? initialProject).resources;
				const nextUrls = new Map(urls);
				let changed = false;
				for (const resourceUid of listenersById.keys()) {
					const resource = resources.find((entry) => entry.uid === resourceUid);
					const previous = urls.get(resourceUid);
					if (resource === undefined) {
						if (previous === undefined) continue;
						nextUrls.delete(resourceUid);
					} else {
						if (previous?.version === resource.version) continue;
						if (owner.admission?.resources !== resources) {
							const scope = yield* Scope.fork(owner.scope);
							const session = yield* owner.resourceUrls.openSessionFx.pipe(
								Effect.provideService(Scope.Scope, scope),
								Effect.onError((cause) =>
									Scope.close(scope, Exit.failCause(cause)),
								),
							);
							// Admission pins this exact source snapshot. Older sessions retain URLs
							// still used by the DOM until the provider itself retires.
							owner.admission = {
								resources,
								session,
							};
						}
						const url = owner.admission.session.readUrlFn({
							projectId: initialProject.projectId,
							resourceUid,
							version: resource.version,
						});
						nextUrls.set(resourceUid, {
							url,
							version: resource.version,
						});
					}
					changed = true;
				}
				return changed ? nextUrls : urls;
			});
		// Native settlement is the only snapshot, including defects raised outside React callbacks.
		const reconcileFn = (owner: MountedResourceUrls) => {
			if (mounted !== owner || Exit.isFailure(snapshot)) return;
			const previous = snapshot.value;
			const settled = Effect.runSyncExitWith(owner.context)(reconcileFx(owner, previous));
			if (Exit.isSuccess(settled) && settled.value === previous) return;
			snapshot = settled;
			const changedListeners = new Set<() => void>();
			for (const [resourceUid, listeners] of listenersById) {
				if (
					Exit.isSuccess(settled) &&
					previous.get(resourceUid) === settled.value.get(resourceUid)
				)
					continue;
				for (const listener of listeners) changedListeners.add(listener.notifyFn);
			}
			for (const listenerFn of changedListeners) listenerFn();
		};
		const readSnapshotFn = () => {
			if (Exit.isFailure(snapshot)) throw snapshot.cause;
			return snapshot.value;
		};
		return {
			readFn: (resourceUid) => readSnapshotFn().get(resourceUid)?.url,
			readSnapshotFn,
			subscribeFn: (resourceUid, listenerFn) => {
				let listeners = listenersById.get(resourceUid);
				if (listeners === undefined) {
					listeners = new Set();
					listenersById.set(resourceUid, listeners);
				}
				// Each subscription has its own receipt, including repeated callback identities.
				const subscription = {
					notifyFn: listenerFn,
				};
				listeners.add(subscription);
				if (mounted !== undefined) reconcileFn(mounted);
				return () => {
					listeners.delete(subscription);
					if (listeners.size > 0 || listenersById.get(resourceUid) !== listeners) return;
					listenersById.delete(resourceUid);
					if (Exit.isFailure(snapshot) || !snapshot.value.has(resourceUid)) return;
					const nextUrls = new Map(snapshot.value);
					nextUrls.delete(resourceUid);
					snapshot = Exit.succeed(nextUrls);
				};
			},
			mountFx: Effect.gen(function* () {
				const context = yield* Effect.context<never>();
				const resourceUrls = yield* ProjectResourceUrls;
				const scope = yield* Scope.make();
				const owner: MountedResourceUrls = {
					context,
					scope,
					resourceUrls,
				};
				let unsubscribeFn: (() => void) | undefined;
				yield* Effect.addFinalizer((exit) =>
					Effect.sync(() => {
						unsubscribeFn?.();
						if (mounted !== owner) return;
						mounted = undefined;
						listenersById.clear();
						snapshot = Exit.succeed(new Map());
					}).pipe(Effect.andThen(Scope.close(scope, exit))),
				);
				mounted = owner;
				unsubscribeFn = registry.subscribe(projectAtom, () => reconcileFn(owner));
				reconcileFn(owner);
			}).pipe(Effect.uninterruptible),
		};
	});
