import { useRef, useState, type FormEvent, type RefObject } from "react";
import { match, P } from "ts-pattern";

import { useStudioSaveShortcut } from "~studio/studio-control/ui/useStudioSaveShortcut";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

/** Projects a repository identity conflict back onto the Project ID control. */
const readProjectIdCollisionErrorFn = (error: unknown) =>
	error instanceof ProjectRepositoryError
		? match(error)
				.with(
					{
						operation: "create-project",
						message: P.string.regex(/^Studio project .+ already exists\.$/),
					},
					() => "A project with this ID already exists.",
				)
				.otherwise(() => undefined)
		: undefined;

export namespace useProjectIdDialogFormController {
	export interface Props {
		readonly error?: unknown;
		readonly initialProjectId: string;
		readonly onCancelFn: () => void;
		readonly onSubmitFn: (projectId: string) => void;
		readonly pending: boolean;
	}

	export interface Output {
		readonly formRef: RefObject<HTMLFormElement | null>;
		readonly projectId: string;
		readonly fieldError: string | undefined;
		readonly projectIdCollisionError: string | undefined;
		readonly changeProjectIdFn: (value: string) => void;
		readonly cancelFn: () => void;
		readonly submitFn: (event: FormEvent<HTMLFormElement>) => void;
	}
}

/** Owns the Create dialog's Project ID draft; the catalog owns admission and settlement. */
export const useProjectIdDialogFormController = ({
	error,
	initialProjectId,
	onCancelFn,
	onSubmitFn,
	pending,
}: useProjectIdDialogFormController.Props): useProjectIdDialogFormController.Output => {
	const formRef = useRef<HTMLFormElement>(null);
	const [draft, setDraftFn] = useState({
		projectId: initialProjectId,
		submitted: false,
	});
	const parsed = OpaqueIdSchema.safeParse(draft.projectId);
	const projectIdCollisionError = readProjectIdCollisionErrorFn(error);
	let fieldError: string | undefined;
	if (draft.submitted)
		fieldError = parsed.success ? projectIdCollisionError : "Project ID is required.";
	useStudioSaveShortcut({
		target: formRef,
		saveEnabled: !pending,
		saveFn: () => formRef.current?.requestSubmit(),
	});
	return {
		formRef,
		projectId: draft.projectId,
		fieldError,
		projectIdCollisionError,
		changeProjectIdFn: (value) =>
			setDraftFn({
				projectId: value,
				submitted: false,
			}),
		cancelFn: () => {
			if (!pending) onCancelFn();
		},
		submitFn: (event) => {
			event.preventDefault();
			if (pending) return;
			setDraftFn({
				projectId: draft.projectId,
				submitted: true,
			});
			if (parsed.success) onSubmitFn(parsed.data);
		},
	};
};
