import { ResourceUrlContext } from "~/authoring-session/ui/ResourceUrlContext";
import { type PropsWithChildren } from "react";
import { useProjectResourceUrlStore } from "~/authoring-session/ui/useProjectResourceUrlStore";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";

const ResourceUrlProvider = ({
	children,
	...props
}: PropsWithChildren<useProjectResourceUrlStore.Props>) => {
	const store = useProjectResourceUrlStore(props);
	return <ResourceUrlContext value={store}>{children}</ResourceUrlContext>;
};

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
