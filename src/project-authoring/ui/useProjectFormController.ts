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
import type { Project } from "~/project-authoring/type/Project";
import { type ProjectFormSchema } from "~/project-authoring/schema/ProjectFormSchema";
import { createProjectConfigFn } from "~/project-authoring/fn/createProjectConfigFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { useAppForm } from "~/authoring-form/ui/EditorForm";
import { useAuthoringFormValidation } from "~/authoring-form/ui/useAuthoringFormValidation";
import { useAuthoringDraftRevision } from "~/authoring-form/ui/useAuthoringDraftRevision";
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

const readProjectFormValuesFn = (project: Pick<Project, "config">): ProjectFormSchema.Type => ({
	title: project.config.meta.title,
	introduction: project.config.meta.introduction ?? "",
	hero: project.config.resources.hero,
	avatars: {
		"avatar-01": project.config.resources["avatar-01"] ?? "",
		"avatar-02": project.config.resources["avatar-02"] ?? "",
		"avatar-03": project.config.resources["avatar-03"] ?? "",
		"avatar-04": project.config.resources["avatar-04"] ?? "",
		"avatar-05": project.config.resources["avatar-05"] ?? "",
		"avatar-06": project.config.resources["avatar-06"] ?? "",
		"avatar-07": project.config.resources["avatar-07"] ?? "",
		"avatar-08": project.config.resources["avatar-08"] ?? "",
	},
	board: {
		...project.config.meta.board,
	},
	templates: (project.config.templates ?? []).map((template) => ({
		...template,
		board: template.board.map((cell) => ({
			...cell,
		})),
	})),
	start: {
		currentSpace: project.config.start.currentSpace,
		spaces: project.config.start.spaces.map((entry) => ({
			...entry,
		})),
	},
});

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
	const sessionGeneration = useRef(0);
	useLayoutEffect(
		() => () => {
			sessionGeneration.current += 1;
		},
		[
			project.projectId,
		],
	);
	const canonicalValues = useMemo(
		() => readProjectFormValuesFn(project),
		[
			project,
		],
	);
	const schema = useMemo(
		() => createProjectFormSchema(project),
		[
			project,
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
	const submitSucceeded = useRef(false);
	const notifyOnSaved = useRef(true);
	const form = useAppForm({
		defaultValues: canonicalValues,
		validationLogic: revalidateLogic({
			mode: "submit",
			modeAfterSubmission: "change",
		}),
		validators: {
			onDynamic: schema,
		},
		onSubmit: async ({ formApi, value }) => {
			const submittedSession = sessionGeneration.current;
			const parsed = schema.parse(value);
			const config = createProjectConfigFn(project, parsed);
			await saveConfigFn({
				config,
				expectedRevision: draftRevision.current,
			});
			// Persistence survives the draft; completion UI belongs only to its original session.
			if (sessionGeneration.current !== submittedSession) return;
			submitSucceeded.current = true;
			formApi.reset(parsed);
			if (notifyOnSaved.current) await onSavedFn?.();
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
	const touched = useStore(form.store, (state) => state.isTouched);
	const draftRevision = useAuthoringDraftRevision(project.revision, touched);
	const submitting = useStore(form.store, (state) => state.isSubmitting);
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
			const submittedSession = sessionGeneration.current;
			submitSucceeded.current = false;
			notifyOnSaved.current = notify;
			try {
				await form.handleSubmit();
			} finally {
				notifyOnSaved.current = true;
			}
			if (sessionGeneration.current !== submittedSession) return false;
			if (!submitSucceeded.current) {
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
			return submitSucceeded.current;
		},
		[
			dirty,
			form,
			onInvalidDestinationFn,
			submitting,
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
	const discardFn = useCallback(
		() => form.reset(canonicalValues),
		[
			canonicalValues,
			form,
		],
	);
	useEditorUnsavedChangesRegistration({
		discardFn,
		id: `project:${project.projectId}`,
		isDirtyFn: () => form.state.isDirty,
		isValidFn: () => schema.safeParse(form.state.values).success,
		ownsRouteFn: (location) =>
			(location.routeId === "/editor/$projectId/project/form" ||
				location.routeId === "/editor/$projectId/project/form/" ||
				location.routeId === "/editor/$projectId/project/form/$sectionId") &&
			location.params.projectId === project.projectId,
		saveFn: saveDraftFn,
	});
	const firstValidationIssue = validationIssues[0];
	const error =
		RendererRuntime.runSync(readSettledAsyncResultErrorFx(saveResult)) ??
		(firstValidationIssue === undefined
			? undefined
			: `${readProjectFormValidationLocationFn(firstValidationIssue.path, currentValues, translator.textFn)}: ${firstValidationIssue.message}`);
	return useMemo(
		() => ({
			canonicalValues,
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
