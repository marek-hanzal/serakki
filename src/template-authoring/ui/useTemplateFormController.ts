import { resolvePath } from "@tanstack/react-router";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { readStudioProjectSourceFx } from "~/authoring-session/fx/readStudioProjectSourceFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Cause, Effect, Exit, Option } from "effect";
import { readProjectCommandFailureFn } from "~/project-authoring/fn/readProjectCommandFailureFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";
import type { z } from "zod";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioUnsavedChangesRegistration } from "~/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { useStudioDraftSession } from "~/authoring-session/ui/useStudioDraftSession";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";

export namespace useTemplateFormController {
	export interface Output {
		readonly project: ProjectPayloadSchema.Type;
		readonly confirmation?: useStudioDraftSession.Confirmation;
		readonly value: TemplateSchema.Type;
		readonly dimensions?: SizeSchema.Type;
		readonly setValueFn: Dispatch<SetStateAction<TemplateSchema.Type>>;
		readonly touchFieldFn: (field: string) => void;
		readonly dirty: boolean;
		readonly missing: boolean;
		readonly canSave: boolean;
		readonly retainDraft: boolean;
		readonly saving: boolean;
		readonly saveFn: () => Promise<boolean>;
		readonly discardFn: () => void;
		readonly error?: string;
		readonly issues: ReadonlyArray<z.core.$ZodIssue>;
	}
	export interface Props {
		readonly template?: TemplateSchema.Type;
		readonly onSavedFn: (uid: string) => void | Promise<void>;
	}
}

/** One revision-pinned template draft; admitted persistence outlives its mounted form. */
export const useTemplateFormController = ({
	template,
	onSavedFn,
}: useTemplateFormController.Props): useTemplateFormController.Output => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const [initial] = useState(() => ({
		isNew: template === undefined,
		value: template ?? {
			uid: RendererRuntime.runSync(
				Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
			),
			title: "",
			atmosphereUid: "",
			...project.config.meta.board,
			board: [],
		},
	}));
	const { canActFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `template:${initial.value.uid}:${initial.isNew}`,
	});
	const canonical =
		project.config.templates?.find((entry) => entry.uid === initial.value.uid) ??
		template ??
		initial.value;
	const [draft, setDraftFn] = useState<{
		readonly source: TemplateSchema.Type;
		readonly value: TemplateSchema.Type;
	}>();
	const [error, setErrorFn] = useState<string>();
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const [attemptedSave, setAttemptedSaveFn] = useState(false);
	const [touchedFields, setTouchedFieldsFn] = useState<ReadonlySet<string>>(() => new Set());
	const { active, claimFn, releaseFn, readActiveFn } = useExclusiveAction<{
		readonly value: TemplateSchema.Type;
	}>();
	const saving = active !== null;
	// Only a draft or admitted write retains fields; pristine forms project canonical source directly.
	const value = draft?.value ?? active?.value ?? canonical;
	const dirty = draft !== undefined;
	const setValueFn = useCallback<Dispatch<SetStateAction<TemplateSchema.Type>>>(
		(next) => {
			if (!canActFn() || readActiveFn() !== null) return;
			setDraftFn((current) => {
				const source = current?.source ?? canonical;
				const value = typeof next === "function" ? next(current?.value ?? canonical) : next;
				return JSON.stringify(value) === JSON.stringify(source)
					? undefined
					: {
							source,
							value,
						};
			});
		},
		[
			canonical,
			canActFn,
			readActiveFn,
		],
	);
	const missing =
		!initial.isNew &&
		!project.config.templates?.some((entry) => entry.uid === initial.value.uid);
	const session = useStudioDraftSession({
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
	const renderCurrentFn = session.captureFn();
	const validation = TemplateSchema.safeParse(value);
	// Board editing remains available while unrelated draft fields are invalid.
	const dimensions = SizeSchema.safeParse({
		width: value.width,
		height: value.height,
	});
	const touchFieldFn = useCallback(
		(field: string) => {
			if (!canActFn()) return;
			setTouchedFieldsFn((current) => new Set(current).add(field));
			setErrorFn(undefined);
		},
		[
			canActFn,
		],
	);
	const discardDraftFn = useCallback(() => {
		session.resetFn();
		setDraftFn(undefined);
		setErrorFn(undefined);
		setAttemptedSaveFn(false);
		setTouchedFieldsFn(new Set());
	}, [
		session.resetFn,
	]);
	const discardFn = useCallback(() => {
		if (canActFn()) discardDraftFn();
	}, [
		canActFn,
		discardDraftFn,
	]);
	const saveDraftFn = useCallback(
		async (canAdmitFn?: () => boolean) => {
			if (
				!renderCurrentFn() ||
				(canAdmitFn !== undefined && !canAdmitFn()) ||
				readActiveFn() !== null
			)
				return false;
			const parsed = TemplateSchema.safeParse(value);
			if (!parsed.success) {
				setAttemptedSaveFn(true);
				setErrorFn(parsed.error.issues[0]?.message);
				return false;
			}
			const isCurrentFn = renderCurrentFn;
			const action = {
				value,
			};
			if (!claimFn(action)) return false;
			setErrorFn(undefined);
			try {
				if (missing)
					throw new ProjectOperationError({
						reason: "invalid-config",
						message:
							"This template was deleted while you were editing. Your draft has not been saved.",
					});
				const attempt = await session.saveWithConfirmationFn({
					canAdmitFn,
					source: {
						token: project.revision,
						value: project,
					},
					readSourceFn: async () => {
						const exit = await RendererRuntime.runPromiseExit(
							readStudioProjectSourceFx(project.projectId),
						);
						if (Exit.isFailure(exit))
							throw Option.getOrElse(
								readProjectCommandFailureFn(exit.cause),
								() => exit.cause,
							);
						const fresh = exit.value;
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
					writeFn: async ({ token, value: fresh }) => {
						const exit = await RendererRuntime.runPromiseExit(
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
						);
						if (Exit.isFailure(exit)) {
							const expected = readProjectCommandFailureFn(exit.cause);
							// The draft owner suppresses retired write rejections, so diagnostics must settle here.
							if (
								!isCurrentFn() &&
								Option.isNone(expected) &&
								!Cause.hasInterruptsOnly(exit.cause)
							)
								console.error("Retired template save failed.", exit.cause);
							throw Option.getOrElse(expected, () => exit.cause);
						}
						return exit.value;
					},
				});
				if (!attempt.saved) return false;
				if (!isCurrentFn()) return false;
				// Navigation reads the unsaved owner before React necessarily commits these state updates.
				session.settleFn(session.expectedTokenRef.current);
				setDraftFn(undefined);
				setAttemptedSaveFn(false);
				setTouchedFieldsFn(new Set());
				return true;
			} catch (cause) {
				if (
					cause instanceof ProjectOperationError ||
					cause instanceof ProjectRepositoryError
				) {
					if (isCurrentFn()) setErrorFn(cause.message);
				} else {
					const exactCause = Cause.isCause(cause) ? cause : Cause.die(cause);
					if (isCurrentFn()) setFailureFn(exactCause);
					else if (!Cause.hasInterruptsOnly(exactCause))
						console.error("Retired template save failed.", exactCause);
				}
				return false;
			} finally {
				releaseFn(action);
			}
		},
		[
			missing,
			project,
			value,
			renderCurrentFn,
			session.saveWithConfirmationFn,
			initial.isNew,
			session.settleFn,
			session.expectedTokenRef,
			claimFn,
			releaseFn,
			readActiveFn,
		],
	);

	const saveFn = useCallback(async () => {
		const isCurrentFn = session.captureFn();
		if (!canActFn()) return false;
		const saved = await saveDraftFn(canActFn);
		if (saved && isCurrentFn()) await onSavedFn(value.uid);
		return saved;
	}, [
		saveDraftFn,
		canActFn,
		onSavedFn,
		value.uid,
		session.captureFn,
	]);
	useStudioUnsavedChangesRegistration({
		id: `template:${project.projectId}:${value.uid}`,
		discardFn: discardDraftFn,
		isDirtyFn: session.isDirtyFn,
		isValidFn: () => session.canSave && validation.success,
		ownsRouteFn: (location) =>
			initial.isNew
				? (location.routeId === resolvePath(studioEntry, "./templates/new", "preserve") ||
						location.routeId ===
							resolvePath(studioEntry, "./templates/new/$sectionId", "preserve")) &&
					"projectId" in location.params &&
					location.params.projectId === project.projectId
				: (location.routeId ===
						resolvePath(studioEntry, "./templates/$templateUid/form", "preserve") ||
						location.routeId ===
							resolvePath(
								studioEntry,
								"./templates/$templateUid/form/$sectionId",
								"preserve",
							)) &&
					"projectId" in location.params &&
					location.params.projectId === project.projectId &&
					"templateUid" in location.params &&
					location.params.templateUid === value.uid,
		saveFn: saveDraftFn,
	});
	if (failure !== undefined) throw failure;
	return {
		project,
		confirmation: session.confirmation,
		value,
		dimensions: dimensions.success ? dimensions.data : undefined,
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
