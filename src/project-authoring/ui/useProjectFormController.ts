import { readEditorProjectSourceFx } from "~/authoring-session/fx/readEditorProjectSourceFx";
import { isEditorWriteConflictFn } from "~/authoring-session/fn/isEditorWriteConflictFn";
import { readEditorFormIssuesFn } from "~/editor-control/fn/readEditorFormIssuesFn";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { useTranslator } from "~/translation/ui/useTranslator";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { revalidateLogic, useStore } from "@tanstack/react-form";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";

import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { createProjectFormSchema } from "~/project-authoring/schema/createProjectFormSchema";
import { type ProjectFormSchema } from "~/project-authoring/schema/ProjectFormSchema";
import { applyProjectFormDraftFn } from "~/project-authoring/fn/applyProjectFormDraftFn";
import { readProjectFormValuesFn } from "~/project-authoring/fn/readProjectFormValuesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { useAppForm } from "~/authoring-form/ui/EditorForm";
import { useAuthoringFormValidation } from "~/authoring-form/ui/useAuthoringFormValidation";
import { useEditorDraftSession } from "~/authoring-session/ui/useEditorDraftSession";
import {
	readProjectFormDestinationForPathFn,
	type ProjectFormDestination,
} from "~/project-authoring/fn/readProjectFormDestinationForPathFn";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { useEditorUnsavedChangesRegistration } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";

const ProjectFormPathLabelBySegment = {
	avatars: "About avatars",
	board: "Board",
	height: "Height",
	hero: "Hero image",
	start: "Initial layout",
	title: "Title",
	introduction: "Introduction",
	width: "Width",
} as const satisfies Partial<Record<string, string>>;

const readProjectFormValidationLocationFn = (
	path: ReadonlyArray<PropertyKey>,
	values: ProjectFormSchema.Type,
	textFn: (key: string) => string,
) => {
	const [head, second, third] = path;
	if (head === "avatars" && typeof second === "string") return second;
	if (head === "start" && second === "spaces" && typeof third === "number") {
		const entry = values.start.spaces[third];
		return entry === undefined ? textFn("Board") : `${textFn("Space")} · ${entry.space}`;
	}
	if (head === "templates" && typeof second === "number")
		return values.templates[second]?.title ?? textFn("Templates");

	const labels = path.flatMap((segment) => {
		if (typeof segment !== "string") return [];
		const label: unknown = Reflect.get(ProjectFormPathLabelBySegment, segment);
		return typeof label !== "string"
			? []
			: [
					textFn(label),
				];
	});
	return labels.length === 0 ? textFn("Project") : labels.join(" → ");
};

const createSaveProjectConfigCommandAtomFn = RendererRuntime.runSync(
	Effect.map(
		Effect.all([
			ProjectRepository,
			ProjectWriteAdmission,
		]),
		([repository, admission]) =>
			(projectId: string) =>
				Atom.fn((props: Omit<saveProjectConfigFx.Props, "projectId">) =>
					saveProjectConfigFx({
						...props,
						projectId,
					}).pipe(
						Effect.provideService(ProjectRepository, repository),
						Effect.provideService(ProjectWriteAdmission, admission),
					),
				).pipe(Atom.setIdleTTL(0)),
	),
);

export namespace useProjectFormController {
	export interface Props {
		readonly onInvalidDestinationFn: (
			destination: ProjectFormDestination,
		) => void | Promise<void>;
		readonly onSavedFn?: () => void | Promise<void>;
	}

	/** Inferred to preserve TanStack Form's configured hook API without mirroring generics. */
	export type Output = ReturnType<typeof useProjectFormController>;
}

export const useProjectFormController = ({
	onInvalidDestinationFn,
	onSavedFn,
}: useProjectFormController.Props) => {
	const translator = useTranslator();
	const project = useEditorProject();
	const canonicalValues = useMemo(
		() => readProjectFormValuesFn(project),
		[
			project,
		],
	);
	const adoptedSourceRef = useRef(canonicalValues);
	const baseline = adoptedSourceRef.current;
	const schema = useMemo(
		() => createProjectFormSchema(project, baseline),
		[
			project,
			baseline,
		],
	);
	// A replacement form owns fresh command state; durable writes keep their own lifetime.
	const saveConfigAtom = useMemo(
		() => createSaveProjectConfigCommandAtomFn(project.projectId),
		[
			project.projectId,
		],
	);
	const saveResult = useAtomValue(saveConfigAtom);
	const saveConfigFn = useAtomSet(saveConfigAtom, {
		mode: "promise",
	});
	const form = useAppForm({
		defaultValues: canonicalValues,
		validationLogic: revalidateLogic({
			mode: "submit",
			modeAfterSubmission: "change",
		}),
		validators: {
			onDynamic: schema,
		},
		// The initiating capture must survive TanStack's awaited validation before write admission.
		onSubmitMeta: {
			isCurrentFn: (): boolean => false,
			notify: false,
			succeeded: false,
		},
		onSubmit: async ({ formApi, value, meta: submission }) => {
			if (!submission.isCurrentFn()) return;
			const parsed = schema.parse(value);
			const attempt = await session.saveWithConfirmationFn({
				source: {
					token: project.revision,
					value: project,
				},
				readSourceFn: async () => {
					const fresh = await RendererRuntime.runPromise(
						readEditorProjectSourceFx(project.projectId),
					);
					return {
						token: fresh.revision,
						value: fresh,
					};
				},
				writeFn: ({ token, value: fresh }) => {
					const draft = applyProjectFormDraftFn(fresh, parsed, baseline);
					if (draft.missingTemplateUids.length > 0 || draft.missingStartSpaces.length > 0)
						throw new ProjectOperationError({
							reason: "invalid-config",
							message:
								"An edited template or initial space was deleted while you were editing. Your draft has not been saved.",
						});
					return saveConfigFn({
						config: draft.config,
						expectedRevision: token,
					});
				},
			});
			if (!attempt.saved) return;
			// Persistence survives the draft; completion UI belongs only to its original session.
			if (!submission.isCurrentFn()) return;
			submission.succeeded = true;
			session.settleFn(session.expectedTokenRef.current);
			const savedValues = readProjectFormValuesFn({
				config: prepareGameConfigFn(attempt.value),
			});
			adoptedSourceRef.current = savedValues;
			formApi.reset(savedValues);
			if (submission.notify) await onSavedFn?.();
		},
	});
	// Recheck a changed project snapshot through the same form-owned validator.
	useLayoutEffect(() => {
		void form.validate("change");
	}, [
		form,
		schema,
	]);
	const dirty = useStore(form.store, (state) => state.isDirty);
	const submitting = useStore(form.store, (state) => state.isSubmitting);
	const session = useEditorDraftSession({
		identity: JSON.stringify([
			project.projectId,
			"project",
		]),
		token: project.revision,
		dirty,
		pending: submitting,
	});
	useLayoutEffect(() => {
		if (session.retainDraft || adoptedSourceRef.current === canonicalValues) return;
		// TanStack keeps touched defaults; pristine publication must adopt values and admission together.
		adoptedSourceRef.current = canonicalValues;
		form.reset(canonicalValues);
	}, [
		session.retainDraft,
		canonicalValues,
		form,
	]);

	const submissionAttempts = useStore(form.store, (state) => state.submissionAttempts);
	const currentValues = useStore(form.store, (state) => state.values);
	const validationErrors = useStore(form.store, (state) => state.errorMap.onDynamic);
	const validationIssues = useAuthoringFormValidation({
		errors: validationErrors,
		submissionAttempts,
	});
	const runSaveFn = useCallback(
		async (notify: boolean) => {
			if (!dirty || submitting) return false;
			const submission = {
				isCurrentFn: session.captureFn(),
				notify,
				succeeded: false,
			};
			await form.handleSubmit(submission);
			if (!submission.isCurrentFn()) return false;
			if (!submission.succeeded) {
				const issue = readEditorFormIssuesFn({
					errors: form.state.errorMap.onDynamic,
				})[0];
				if (issue !== undefined) {
					await onInvalidDestinationFn(readProjectFormDestinationForPathFn(issue.path));
					const focusInvalidFieldFn = () =>
						document
							.querySelector<HTMLElement>(
								"input[data-ui-invalid='true'], textarea[data-ui-invalid='true'], button[data-ui-invalid='true'], [data-ui-invalid='true'] input, [data-ui-invalid='true'] textarea, [data-ui-invalid='true'] button",
							)
							?.focus();
					if (typeof requestAnimationFrame === "function") {
						requestAnimationFrame(focusInvalidFieldFn);
					} else {
						setTimeout(focusInvalidFieldFn, 0);
					}
				}
			}
			return submission.succeeded;
		},
		[
			dirty,
			form,
			onInvalidDestinationFn,
			submitting,
			session.captureFn,
		],
	);
	const saveFn = useCallback(
		() => runSaveFn(true),
		[
			runSaveFn,
		],
	);
	const saveDraftFn = useCallback(
		() => runSaveFn(false),
		[
			runSaveFn,
		],
	);
	const discardFn = useCallback(() => {
		session.resetFn();
		adoptedSourceRef.current = canonicalValues;
		form.reset(canonicalValues);
	}, [
		canonicalValues,
		form,
		session.resetFn,
	]);
	useEditorUnsavedChangesRegistration({
		discardFn,
		id: `project:${project.projectId}`,
		isDirtyFn: session.isDirtyFn,
		isValidFn: () => schema.safeParse(form.state.values).success,
		ownsRouteFn: (location) =>
			(location.routeId === "/editor/$projectId/project/form" ||
				location.routeId === "/editor/$projectId/project/form/" ||
				location.routeId === "/editor/$projectId/project/form/$sectionId") &&
			location.params.projectId === project.projectId,
		saveFn: saveDraftFn,
	});
	const firstValidationIssue = validationIssues[0];
	const commandError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(saveResult));
	const error =
		session.error ??
		(isEditorWriteConflictFn(commandError) ? undefined : commandError) ??
		(firstValidationIssue === undefined
			? undefined
			: `${readProjectFormValidationLocationFn(firstValidationIssue.path, currentValues, translator.textFn)}: ${firstValidationIssue.message}`);
	return useMemo(
		() => ({
			canonicalValues,
			confirmation: session.confirmation,
			discardFn,
			error,
			form,
			isDirty: dirty,
			isSaving: submitting,
			project,
			saveFn,
			validationIssues,
		}),
		[
			canonicalValues,
			session.confirmation,
			discardFn,
			dirty,
			error,
			form,
			project,
			saveFn,
			submitting,
			validationIssues,
		],
	);
};
