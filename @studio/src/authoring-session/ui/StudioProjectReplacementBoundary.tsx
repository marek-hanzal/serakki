import { useAtomValue } from "@effect/atom-react";
import { Fragment, type PropsWithChildren } from "react";

import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";

/** Recreates project-bound renderer owners only after an explicit whole-project replacement. */
export const StudioProjectReplacementBoundary = ({ children }: PropsWithChildren) => {
	const project = useStudioProject();
	const replacementEpoch = useAtomValue(StudioProjectReplacementEpochAtom(project.projectId));
	return <Fragment key={`${project.projectId}:${replacementEpoch}`}>{children}</Fragment>;
};
