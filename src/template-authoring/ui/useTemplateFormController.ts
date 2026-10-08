import { readEditorProjectSourceFx } from "~/authoring-session/fx/readEditorProjectSourceFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorUnsavedChangesRegistration } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { useEditorDraftSession } from "~/authoring-session/ui/useEditorDraftSession";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";

export namespace useTemplateFormController {
	export interface Props {
		readonly template?: TemplateSchema.Type;
		readonly onSavedFn: (uid: string) => void | Promise<void>;
	}
}

/** One revision-pinned template draft; admitted persistence outlives its mounted form. */
export const useTemplateFormController = ({
	template,
	onSavedFn,
}: useTemplateFormController.Props) => {
	const project = useEditorProject();
	const [initial] = useState(() => ({
		isNew: template === undefined,
		value: template ?? {
			uid: RendererRuntime.runSync(
				Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
			),
			title: "",
			...project.config.meta.board,
			board: [],
		},
	}));
	const [value, setValueFn] = useState<TemplateSchema.Type>(initial.value);
	const [savedValue, setSavedValueFn] = useState(initial.value);
	const [error, setErrorFn] = useState<string>();
	const [attemptedSave, setAttemptedSaveFn] = useState(false);
	const [touchedFields, setTouchedFieldsFn] = useState<ReadonlySet<string>>(() => new Set());
	const [saving, setSavingFn] = useState(false);
	const pending = useRef(false);
	const dirty = JSON.stringify(value) !== JSON.stringify(savedValue);
	const missing =
		!initial.isNew &&
		!project.config.templates?.some((entry) => entry.uid === initial.value.uid);
	const session = useEditorDraftSession({
		identity: JSON.stringify([
			project.projectId,
			"template",
			initial.value.uid,
		]),
		token: project.revision,
		dirty,
		pending: saving,
		missing,
	});
	const validation = TemplateSchema.safeParse(value);
	const touchFieldFn = useCallback((field: string) => {
		setTouchedFieldsFn((current) => new Set(current).add(field));
		setErrorFn(undefined);
	}, []);
	const discardFn = useCallback(() => {
		session.resetFn();
		const canonical =
			project.config.templates?.find((entry) => entry.uid === value.uid) ?? savedValue;
		setValueFn(canonical);
		setSavedValueFn(canonical);
		setErrorFn(undefined);
		setAttemptedSaveFn(false);
		setTouchedFieldsFn(new Set());
	}, [
		session.resetFn,
		project.config.templates,
		value.uid,
		savedValue,
	]);
	const saveDraftFn = useCallback(async () => {
		if (pending.current) return false;
		const parsed = TemplateSchema.safeParse(value);
		if (!parsed.success) {
			setAttemptedSaveFn(true);
			setErrorFn(parsed.error.issues[0]?.message);
			return false;
		}
		const isCurrentFn = session.captureFn();
		pending.current = true;
		setSavingFn(true);
		setErrorFn(undefined);
		try {
			if (missing)
				throw new ProjectOperationError({
					reason: "invalid-config",
					message:
						"This template was deleted while you were editing. Your draft has not been saved.",
				});
			const attempt = await session.saveWithConfirmationFn({
				source: {
					token: project.revision,
					value: project,
				},
				readSourceFn: async () => {
					const fresh = await RendererRuntime.runPromise(
						readEditorProjectSourceFx(project.projectId),
					);
					if (
						!initial.isNew &&
						!fresh.config.templates?.some((entry) => entry.uid === value.uid)
					)
						throw new ProjectOperationError({
							reason: "invalid-config",
							message:
								"This template was deleted while you were editing. Your draft has not been saved.",
						});
					return {
						token: fresh.revision,
						value: fresh,
					};
				},
				writeFn: ({ token, value: fresh }) =>
					RendererRuntime.runPromise(
						saveProjectConfigFx({
							projectId: project.projectId,
							expectedRevision: token,
							config: {
								...serializeGameConfigFn(fresh.config),
								templates: initial.isNew
									? [
											...(fresh.config.templates ?? []),
											parsed.data,
										]
									: (fresh.config.templates ?? []).map((entry) =>
											entry.uid === value.uid ? parsed.data : entry,
										),
							},
						}),
					),
			});
			if (!attempt.saved) return false;
			if (!isCurrentFn()) return false;
			// Navigation reads the unsaved owner before React necessarily commits these state updates.
			session.settleFn(session.expectedTokenRef.current);
			setValueFn(parsed.data);
			setSavedValueFn(parsed.data);
			setAttemptedSaveFn(false);
			setTouchedFieldsFn(new Set());
			return true;
		} catch (cause) {
			if (isCurrentFn()) setErrorFn(String(cause));
			return false;
		} finally {
			pending.current = false;
			if (isCurrentFn()) setSavingFn(false);
		}
	}, [
		missing,
		project,
		value,
		session.captureFn,
		session.saveWithConfirmationFn,
		initial.isNew,
		session.settleFn,
		session.expectedTokenRef,
	]);
	useLayoutEffect(() => {
		if (session.retainDraft || missing) return;
		if (template !== undefined && JSON.stringify(template) !== JSON.stringify(savedValue)) {
			setValueFn(template);
			setSavedValueFn(template);
		}
	}, [
		session.retainDraft,
		missing,
		project.revision,
		template,
		savedValue,
	]);

	const saveFn = useCallback(async () => {
		const saved = await saveDraftFn();
		if (saved) await onSavedFn(value.uid);
		return saved;
	}, [
		saveDraftFn,
		onSavedFn,
		value.uid,
	]);
	useEditorUnsavedChangesRegistration({
		id: `template:${project.projectId}:${value.uid}`,
		discardFn,
		isDirtyFn: session.isDirtyFn,
		isValidFn: () => session.canSave && validation.success,
		ownsRouteFn: (location) =>
			initial.isNew
				? (location.routeId === "/editor/$projectId/templates/new" ||
						location.routeId === "/editor/$projectId/templates/new/$sectionId") &&
					location.params.projectId === project.projectId
				: (location.routeId === "/editor/$projectId/templates/$templateUid/form" ||
						location.routeId ===
							"/editor/$projectId/templates/$templateUid/form/$sectionId") &&
					location.params.projectId === project.projectId &&
					location.params.templateUid === value.uid,
		saveFn: saveDraftFn,
	});
	return {
		project,
		confirmation: session.confirmation,
		value,
		setValueFn,
		touchFieldFn,
		dirty,
		missing,
		canSave: session.canSave,
		retainDraft: session.retainDraft,
		saving,
		saveFn,
		discardFn,
		error,
		issues: validation.success
			? []
			: validation.error.issues.filter(
					(issue) => attemptedSave || touchedFields.has(String(issue.path[0])),
				),
	};
};
