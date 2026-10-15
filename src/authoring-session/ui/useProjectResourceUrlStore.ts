import { useLayoutEffect, useRef, useState } from "react";
import { Effect, Exit, Scope } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createProjectResourceUrlStoreFx } from "~/authoring-session/fx/createProjectResourceUrlStoreFx";

export namespace useProjectResourceUrlStore {
	export interface Props {
		readonly projectId: string;
		readonly resources: ProjectPayloadSchema.Type["resources"];
	}
}

/** The keyed provider owns one session Scope and retires its projection before closing leases. */
export const useProjectResourceUrlStore = ({
	projectId,
	resources,
}: useProjectResourceUrlStore.Props): createProjectResourceUrlStoreFx.Output => {
	const [store] = useState(() =>
		RendererRuntime.runSync(createProjectResourceUrlStoreFx(projectId)),
	);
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
	return store;
};
