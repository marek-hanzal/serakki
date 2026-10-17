import { RegistryContext } from "@effect/atom-react";
import { useContext, useLayoutEffect, useState } from "react";
import { Effect, Exit, Scope } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createProjectResourceUrlStoreFx } from "~/authoring-session/fx/createProjectResourceUrlStoreFx";

export namespace useProjectResourceUrlStore {
	export interface Props {
		readonly initialProject: ProjectPayloadSchema.Type;
	}
}

/** The keyed provider admits URL sessions after commit and retains them until its users stop. */
export const useProjectResourceUrlStore = ({
	initialProject,
}: useProjectResourceUrlStore.Props): createProjectResourceUrlStoreFx.Output => {
	const registry = useContext(RegistryContext);
	const [store] = useState(() =>
		RendererRuntime.runSync(
			createProjectResourceUrlStoreFx({
				registry,
				initialProject,
			}),
		),
	);
	useLayoutEffect(() => {
		const scope = RendererRuntime.runSync(Scope.make());
		RendererRuntime.runSync(
			store.mountFx.pipe(
				Effect.provideService(Scope.Scope, scope),
				Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))),
			),
		);
		return () => {
			RendererRuntime.runFork(Scope.close(scope, Exit.void));
		};
	}, [
		store,
	]);
	return store;
};
