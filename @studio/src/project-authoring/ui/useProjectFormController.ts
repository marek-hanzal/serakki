import { resolvePath } from "@tanstack/react-router";
import { isMatching, match, P } from "ts-pattern";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { readStudioProjectSourceFx } from "~studio/authoring-session/fx/readStudioProjectSourceFx";
import { isStudioWriteConflictFn } from "~studio/authoring-session/fn/isStudioWriteConflictFn";
import { readStudioFormIssuesFn } from "~studio/studio-control/fn/readStudioFormIssuesFn";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { useStore } from "@tanstack/react-form";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { createProjectFormSchema } from "~studio/project-authoring/schema/createProjectFormSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { type ProjectFormSchema } from "~studio/project-authoring/schema/ProjectFormSchema";
import { applyProjectFormDraftFn } from "~studio/project-authoring/fn/applyProjectFormDraftFn";
import { readProjectFormValuesFn } from "~studio/project-authoring/fn/readProjectFormValuesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import { StudioForm } from "~studio/authoring-form/ui/StudioForm";
import { useAuthoringFormValidation } from "~studio/authoring-form/ui/useAuthoringFormValidation";
import { validateAuthoringFormFn } from "~studio/authoring-form/ui/validateAuthoringFormFn";
import { useStudioDraftSession } from "~studio/authoring-session/ui/useStudioDraftSession";
import { readProjectFormDestinationForPathFn } from "~studio/project-authoring/fn/readProjectFormDestinationForPathFn";
import { type ProjectFormDestination } from "~studio/project-authoring/type/ProjectFormDestination";
import { readSettledAsyncResultErrorFx } from "~studio/ui/fx/readSettledAsyncResultErrorFx";
import { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { focusStudioFieldFx } from "~studio/studio-control/fx/focusStudioFieldFx";

const ProjectFormPathLabelBySegment = {
	defaultSpaceSize: "Default Space size",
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
) => {
	const [head, second, third] = path;
	return match({
		head,
		second,
		third,
	})
		.with(
			{
				head: "start",
				second: "initialSpaceUids",
				third: P.select(P.number),
			},
			(third) => {
				const entry = values.start.initialSpaceUids[third];
				return entry === undefined
					? "Board"
					: (values.spaces.find(({ uid }) => uid === entry)?.title ?? entry);
			},
		)
		.with(
			{
				head: "spaces",
				second: P.select(P.number),
			},
			(second) => values.spaces[second]?.title ?? "Spaces",
		)
		.otherwise(() => {
			const labels = path.flatMap((segment) => {
				if (typeof segment !== "string") return [];
				const label: unknown = Reflect.get(ProjectFormPathLabelBySegment, segment);
				return typeof label !== "string"
					? []
					: [
							label,
						];
			});
			return labels.length === 0 ? "Project" : labels.join(" → ");
		});
};

const createSaveProjectConfigCommandAtomFn = (projectId: string) =>
	RendererCommandRuntime.fn((props: Omit<saveProjectConfigFx.Props, "projectId">) =>
		saveProjectConfigFx({
			...props,
			projectId,
		}),
	).pipe(Atom.setIdleTTL(0));

export namespace useProjectFormController {
	export interface Props {
		readonly canActFn: () => boolean;
		readonly onInvalidDestinationFn: (
			destination: ProjectFormDestination,
		) => void | Promise<void>;
		readonly onSavedFn?: () => void | Promise<void>;
	}

	/** Inferred to preserve TanStack Form's configured hook API without mirroring generics. */
	export type Output = ReturnType<typeof useProjectFormController>;
}

export const useProjectFormController = ({
	canActFn,
	onInvalidDestinationFn,
	onSavedFn,
}: useProjectFormController.Props) => {
	const studioEntry = useStudioEntry();
	const navigation = useStudioShellNavigation();

	const project = useStudioProject();
	const rootRef = useRef<HTMLElement>(null);
	const canonicalValues = useMemo(
		() => readProjectFormValuesFn(project),
		[
			project,
		],
	);
	const [draftSource, setDraftSourceFn] = useState<ProjectPayloadSchema.Type>();
	const source = draftSource?.projectId === project.projectId ? draftSource : project;
	useLayoutEffect(() => {
		// A committed identity change retires its draft, including a later return to that project.
		setDraftSourceFn(undefined);
	}, [
		project.projectId,
	]);
	const baseline = useMemo<ProjectFormSchema.Type>(
		() => readProjectFormValuesFn(source),
		[
			source,
		],
	);
	// Semantic identity replaces a pristine native Form even after blur; dirty drafts keep their source.
	const formId = useMemo(
		() =>
			JSON.stringify([
				project.projectId,
				baseline,
			]),
		[
			project.projectId,
			baseline,
		],
	);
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
	const form = StudioForm.useAppForm({
		formId,
		defaultValues: baseline,
		validationLogic: validateAuthoringFormFn,
		validators: {
			onDynamic: schema,
		},
		// The initiating capture must survive TanStack's awaited validation before write admission.
		onSubmitMeta: {
			canAdmitFn: (): boolean => false,
			isCurrentFn: (): boolean => false,
			notify: false,
			succeeded: false,
		},
		onSubmit: async ({ formApi, value, meta: submission }) => {
			if (!submission.isCurrentFn()) return;
			const parsed = schema.parse(value);
			const attempt = await session.saveWithConfirmationFn({
				canAdmitFn: submission.canAdmitFn,
				source: {
					token: project.revision,
					value: project,
				},
				readSourceFn: async () => {
					const fresh = await RendererRuntime.runPromise(
						readStudioProjectSourceFx(project.projectId),
					);
					return {
						token: fresh.revision,
						value: fresh,
					};
				},
				writeFn: ({ token, value: fresh }) => {
					const draft = applyProjectFormDraftFn(fresh, parsed, baseline);
					if (draft.missingSpaceUids.length > 0)
						throw new ProjectOperationError({
							reason: "invalid-config",
							message:
								"An edited space or initial space was deleted while you were editing. Your draft has not been saved.",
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
			// Accepted normalization settles this draft even when its canonical semantic identity is unchanged.
			formApi.reset(
				readProjectFormValuesFn({
					config: prepareGameConfigFn(attempt.value),
				}),
			);
		},
	});
	const [boardReveal, setBoardRevealFn] = useState<{
		readonly form: typeof form;
		readonly space: number;
	}>();
	const currentFormRef = useRef<typeof form>(undefined);
	useLayoutEffect(() => {
		// Retained callbacks may admit work only for their still-committed native Form.
		currentFormRef.current = form;
		return () => {
			if (currentFormRef.current === form) currentFormRef.current = undefined;
		};
	}, [
		form,
	]);
	useLayoutEffect(() => {
		// Observe the native authoring owner, including Board's direct setFieldValue calls.
		// This captures only the original source; native Form remains the sole draft-value owner.
		const subscription = form.store.subscribe((state) => {
			setDraftSourceFn((captured) => {
				if (state.isDefaultValue && !state.isSubmitting) return undefined;
				return captured?.projectId === source.projectId ? captured : source;
			});
		});
		return () => subscription.unsubscribe();
	}, [
		form,
		source,
	]);
	// Errors from the last Save also expire when the project-relative schema changes.
	useLayoutEffect(() => {
		void form.validate("change");
	}, [
		form,
		schema,
	]);
	const dirty = useStore(form.store, (state) => !state.isDefaultValue);
	const submitting = useStore(form.store, (state) => state.isSubmitting);
	const session = useStudioDraftSession({
		identity: JSON.stringify([
			project.projectId,
			"project",
		]),
		token: project.revision,
		dirty,
		pending: submitting,
	});

	const submissionAttempts = useStore(form.store, (state) => state.submissionAttempts);
	const currentValues = useStore(form.store, (state) => state.values);
	const validationErrors = useStore(form.store, (state) => state.errorMap.onDynamic);
	const validationIssues = useAuthoringFormValidation({
		errors: validationErrors,
		submissionAttempts,
	});
	const runSaveFn = useCallback(
		// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: The Save attempt owns admission, submission and one-shot invalid-field reveal. The deferred focus must retain that same form, values, attempt and rendered section.
		async (notify: boolean) => {
			if (notify && !canActFn()) return false;
			if (currentFormRef.current !== form || !dirty || form.state.isSubmitting) return false;
			const submission = {
				canAdmitFn: notify ? canActFn : () => true,
				isCurrentFn: session.captureFn(),
				notify,
				succeeded: false,
			};
			const values = form.state.values;
			const validation = form.handleSubmit(submission);
			const attempt = form.state.submissionAttempts;
			await validation;
			if (!submission.isCurrentFn()) return false;
			if (!submission.succeeded) {
				const issue = readStudioFormIssuesFn({
					errors: form.state.errorMap.onDynamic,
				})[0];
				if (issue !== undefined) {
					const isValidationCurrentFn = () => {
						if (!submission.isCurrentFn() || currentFormRef.current !== form)
							return false;
						return (
							form.state.values === values &&
							form.state.submissionAttempts === attempt &&
							!form.state.isSubmitting
						);
					};
					if (
						!isValidationCurrentFn() ||
						!submission.canAdmitFn() ||
						!navigation.canNavigateFn()
					)
						return false;
					const destination = readProjectFormDestinationForPathFn(issue.path, values);
					// Each admitted failed Save is a new reveal intent; live diagnostics never move the user's Space.
					if (destination.space !== undefined)
						setBoardRevealFn({
							form,
							space: destination.space,
						});
					await onInvalidDestinationFn(destination);
					const root = rootRef.current;
					if (root === null || root.dataset.uiProjectSection !== destination.sectionId)
						return false;
					const target = root.querySelector<HTMLElement>(
						"input[data-ui-invalid='true'], textarea[data-ui-invalid='true'], button[data-ui-invalid='true'], [data-ui-invalid='true'] input, [data-ui-invalid='true'] textarea, [data-ui-invalid='true'] button",
					);
					if (target === null) return false;
					const focusInvalidFieldFn = () => {
						if (!isValidationCurrentFn() || !navigation.canNavigateFn()) return;
						// Focus belongs to this rendered section and validation, never a successor control.
						if (
							rootRef.current !== root ||
							root.dataset.uiProjectSection !== destination.sectionId ||
							target.closest("[data-ui-invalid='true']") === null
						)
							return;
						RendererRuntime.runSync(
							focusStudioFieldFx({
								root,
								field: target,
							}),
						);
					};
					if (typeof requestAnimationFrame === "function") {
						requestAnimationFrame(focusInvalidFieldFn);
					} else {
						setTimeout(focusInvalidFieldFn, 0);
					}
				}
			}
			if (submission.succeeded) {
				setBoardRevealFn(undefined);
				setDraftSourceFn(undefined);
				session.settleFn(session.expectedTokenRef.current);
				if (submission.notify) await onSavedFn?.();
			}
			return submission.succeeded;
		},
		[
			dirty,
			form,
			canActFn,
			navigation.canNavigateFn,
			onInvalidDestinationFn,
			onSavedFn,
			submitting,
			session.captureFn,
			session.settleFn,
			session.expectedTokenRef,
		],
	);
	const canEditFn = useCallback(
		() => currentFormRef.current === form && !form.state.isSubmitting && canActFn(),
		[
			form,
			canActFn,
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
		if (currentFormRef.current !== form) return;
		session.resetFn();
		form.reset(canonicalValues);
		setBoardRevealFn(undefined);
		setDraftSourceFn(undefined);
	}, [
		canonicalValues,
		form,
		session.resetFn,
	]);
	useStudioUnsavedChangesRegistration({
		discardFn,
		id: `project:${project.projectId}`,
		isDirtyFn: session.isDirtyFn,
		isValidFn: () => schema.safeParse(form.state.values).success,
		ownsRouteFn: (location) =>
			(location.fullPath === resolvePath(studioEntry, "./project/form", "preserve") ||
				location.fullPath === resolvePath(studioEntry, "./project/form/", "preserve") ||
				location.fullPath ===
					resolvePath(studioEntry, "./project/form/$sectionId", "preserve")) &&
			isMatching(
				{
					projectId: project.projectId,
					sectionId: P.optional(P.not("translations")),
				},
				location.params,
			),
		saveFn: saveDraftFn,
	});
	const firstValidationIssue = validationIssues[0];
	const commandError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(saveResult));
	const error =
		session.error ??
		(isStudioWriteConflictFn(commandError) ? undefined : commandError) ??
		(firstValidationIssue === undefined
			? undefined
			: `${readProjectFormValidationLocationFn(firstValidationIssue.path, currentValues)}: ${firstValidationIssue.message}`);
	return useMemo(
		() => ({
			boardReveal: boardReveal?.form === form ? boardReveal : undefined,
			rootRef,
			canonicalValues,
			canEditFn,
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
			boardReveal,
			canonicalValues,
			canEditFn,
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
