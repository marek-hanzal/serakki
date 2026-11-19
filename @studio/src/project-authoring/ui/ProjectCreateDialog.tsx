import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Effect } from "effect";
import { useState } from "react";

import { ProjectIdDialogForm } from "~studio/project-authoring/ui/ProjectIdDialogForm";

interface ProjectCreateDialogProps {
	readonly error?: unknown;
	readonly pending: boolean;
	readonly onCancelFn: () => void;
	readonly onCreateFn: (projectId: string) => void;
}

/** Collects the package identity before creating one managed Studio project. */
export const ProjectCreateDialog = ({
	error,
	pending,
	onCancelFn,
	onCreateFn,
}: ProjectCreateDialogProps) => {
	const [initialProjectId] = useState(
		() =>
			`project-${RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx))}`,
	);
	return (
		<ProjectIdDialogForm
			error={error}
			initialProjectId={initialProjectId}
			mode="create"
			onCancelFn={onCancelFn}
			onSubmitFn={onCreateFn}
			pending={pending}
		/>
	);
};
