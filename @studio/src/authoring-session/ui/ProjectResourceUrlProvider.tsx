import { RegistryContext } from "@effect/atom-react";
import { Effect, Exit, Scope } from "effect";
import { type PropsWithChildren, useContext, useLayoutEffect, useState } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createProjectResourceUrlStoreFx } from "~studio/authoring-session/fx/createProjectResourceUrlStoreFx";
import { ResourceUrlContext } from "~studio/authoring-session/ui/ResourceUrlContext";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

/** The keyed provider resolves exact media capabilities only after commit. */
const useProjectResourceUrlStore = (initialProject: ProjectPayloadSchema.Type) => {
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

const ResourceUrlProvider = ({
	children,
	initialProject,
}: PropsWithChildren<{
	readonly initialProject: ProjectPayloadSchema.Type;
}>) => (
	<ResourceUrlContext value={useProjectResourceUrlStore(initialProject)}>
		{children}
	</ResourceUrlContext>
);

/** Keeps versioned file URLs stable so consumers share unchanged project resources. */
export const ProjectResourceUrlProvider = ({ children }: PropsWithChildren) => {
	const project = useStudioProject();
	return (
		<ResourceUrlProvider
			key={project.projectId}
			initialProject={project}
		>
			{children}
		</ResourceUrlProvider>
	);
};
