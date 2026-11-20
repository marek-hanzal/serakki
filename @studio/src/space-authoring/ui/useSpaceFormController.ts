// long-file: 393 lines; one revision-pinned Space draft: edits, validation, admitted save and unsaved-change registration share one draft session.
import { readOutcomeSchemaIssuesFn } from "~studio/production-authoring/fn/readOutcomeSchemaIssuesFn";
import { resolvePath } from "@tanstack/react-router";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { readStudioProjectSourceFx } from "~studio/authoring-session/fx/readStudioProjectSourceFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Cause, Exit, Option } from "effect";
import { readProjectCommandFailureFn } from "~studio/project-authoring/fn/readProjectCommandFailureFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { useExclusiveAction } from "~studio/studio-control/ui/useExclusiveAction";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { readSpaceAuthoringIssuesFn } from "~studio/space-authoring/fn/readSpaceAuthoringIssuesFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { resizeSpaceMaskFn } from "~studio/space-authoring/fn/resizeSpaceMaskFn";
import { readSpaceSaveBoardFn } from "~studio/space-authoring/fn/readSpaceSaveBoardFn";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import { useStudioDraftSession } from "~studio/authoring-session/ui/useStudioDraftSession";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { isMatching } from "ts-pattern";
import type { z } from "zod";

export namespace useSpaceFormController {
	export interface Output {
		readonly project: ProjectPayloadSchema.Type;
		readonly confirmation?: useStudioDraftSession.Confirmation;
		readonly value: z.infer<typeof SpaceSchema>;
		readonly dimensions?: SizeSchema.Type;
		readonly setValueFn: Dispatch<SetStateAction<z.infer<typeof SpaceSchema>>>;
		readonly touchFieldFn: (field: string) => void;
		readonly dirty: boolean;
		readonly missing: boolean;
		readonly canSave: boolean;
		readonly retainDraft: boolean;
		readonly saving: boolean;
		readonly saveFn: () => Promise<boolean>;
		readonly error?: string;
		readonly issues: ReadonlyArray<StudioFormValidationIssue>;
	}
	export interface Props {
		readonly newUid?: number;
		readonly space?: z.infer<typeof SpaceSchema>;
		readonly onSavedFn: (uid: number) => void | Promise<void>;
	}
}

const readSpaceSaveValueFn = (value: z.infer<typeof SpaceSchema>): z.infer<typeof SpaceSchema> => ({
	uid: value.uid,
	title: value.title,
	atmosphereUid: value.atmosphereUid,
	width: value.width,
	height: value.height,
	mask: value.mask,
	board: readSpaceSaveBoardFn(value),
});

const readSpaceSchemaIssuesFn = (error: z.ZodError, candidate: unknown) =>
	readOutcomeSchemaIssuesFn(error.issues, candidate);

/** One revision-pinned space draft; admitted persistence outlives its mounted form. */
export const useSpaceFormController = ({
	space,
	newUid,
	onSavedFn,
}: useSpaceFormController.Props): useSpaceFormController.Output => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const [initial] = useState(() => {
		const uid = space?.uid ?? newUid;
		if (uid === undefined) throw new Error("New Space routes require a reserved UID.");
		return {
			isNew: space === undefined,
			value: space ?? {
				uid,
				title: "",
				atmosphereUid: project.config.atmospheres[0]?.uid ?? 0,
				...project.config.meta.defaultSpaceSize,
				board: [],
				mask: [],
			},
		};
	});
	const { canActFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `space:${initial.value.uid}:${initial.isNew}`,
	});
	const canonical =
		project.config.spaces?.find((entry) => entry.uid === initial.value.uid) ??
		space ??
		initial.value;
	const [draft, setDraftFn] = useState<{
		readonly source: z.infer<typeof SpaceSchema>;
		readonly value: z.infer<typeof SpaceSchema>;
	}>();
	const [error, setErrorFn] = useState<string>();
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const [attemptedSave, setAttemptedSaveFn] = useState(false);
	const [touchedFields, setTouchedFieldsFn] = useState<ReadonlySet<string>>(() => new Set());
	const { active, claimFn, releaseFn, readActiveFn } = useExclusiveAction<{
		readonly value: z.infer<typeof SpaceSchema>;
	}>();
	const saving = active !== null;
	// Only a draft or admitted write retains fields; pristine forms project canonical source directly.
	const value = draft?.value ?? active?.value ?? canonical;
	const dirty = draft !== undefined;
	const setValueFn = useCallback<Dispatch<SetStateAction<z.infer<typeof SpaceSchema>>>>(
		(next) => {
			if (!canActFn() || readActiveFn() !== null) return;
			setDraftFn((current) => {
				const source = current?.source ?? canonical;
				const previous = current?.value ?? canonical;
				const changed = typeof next === "function" ? next(previous) : next;
				const value =
					changed.width !== previous.width || changed.height !== previous.height
						? {
								...changed,
								mask: resizeSpaceMaskFn(changed),
							}
						: changed;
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
		!initial.isNew && !project.config.spaces?.some((entry) => entry.uid === initial.value.uid);
	const session = useStudioDraftSession({
		identity: JSON.stringify([
			project.projectId,
			"space",
			initial.value.uid,
		]),
		token: project.revision,
		dirty,
		pending: saving,
		missing,
	});
	const renderCurrentFn = session.captureFn();
	const candidate = readSpaceSaveValueFn(value);
	const validation = SpaceSchema.safeParse(candidate);
	const validationIssues = validation.success
		? readSpaceAuthoringIssuesFn(validation.data, project.config)
		: readSpaceSchemaIssuesFn(validation.error, candidate);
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
	const saveDraftFn = useCallback(
		async (canAdmitFn?: () => boolean) => {
			if (
				// biome-ignore lint/plugin/review-long-condition: Save admission checks the current render before invoking the caller, then checks whether that invocation left an action in flight.
				!renderCurrentFn() ||
				(canAdmitFn !== undefined && !canAdmitFn()) ||
				readActiveFn() !== null
			)
				return false;
			const candidate = readSpaceSaveValueFn(value);
			const parsed = SpaceSchema.safeParse(candidate);
			if (!parsed.success) {
				setAttemptedSaveFn(true);
				setErrorFn(readSpaceSchemaIssuesFn(parsed.error, candidate)[0]?.message);
				return false;
			}
			const referenceIssues = readSpaceAuthoringIssuesFn(parsed.data, project.config);
			if (referenceIssues.length > 0) {
				setAttemptedSaveFn(true);
				setErrorFn(referenceIssues[0]?.message);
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
							"This space was deleted while you were editing. Your draft has not been saved.",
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
							!fresh.config.spaces?.some((entry) => entry.uid === value.uid)
						)
							throw new ProjectOperationError({
								reason: "invalid-config",
								message:
									"This space was deleted while you were editing. Your draft has not been saved.",
							});
						return {
							token: fresh.revision,
							value: fresh,
						};
					},
					writeFn: async ({ token, value: fresh }) => {
						const issues = readSpaceAuthoringIssuesFn(parsed.data, fresh.config);
						if (issues.length > 0)
							throw new ProjectOperationError({
								reason: "invalid-config",
								message: issues[0]?.message ?? "Space references are invalid.",
							});
						const authored = serializeGameConfigFn(fresh.config);
						const exit = await RendererRuntime.runPromiseExit(
							saveProjectConfigFx({
								projectId: project.projectId,
								expectedRevision: token,
								config: {
									...authored,
									spaces: initial.isNew
										? [
												...authored.spaces,
												parsed.data,
											]
										: authored.spaces.map((entry) =>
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
								console.error("Retired space save failed.", exit.cause);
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
						console.error("Retired space save failed.", exactCause);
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
		id: `space:${project.projectId}:${value.uid}`,
		discardFn: discardDraftFn,
		isDirtyFn: session.isDirtyFn,
		isValidFn: () => session.canSave && validationIssues.length === 0,
		ownsRouteFn: (location) =>
			initial.isNew
				? (location.fullPath === resolvePath(studioEntry, "./spaces/new", "preserve") ||
						location.fullPath ===
							resolvePath(studioEntry, "./spaces/new/$sectionId", "preserve")) &&
					isMatching(
						{
							projectId: project.projectId,
						},
						location.params,
					)
				: (location.fullPath ===
						resolvePath(studioEntry, "./spaces/$spaceUid/form", "preserve") ||
						location.fullPath ===
							resolvePath(
								studioEntry,
								"./spaces/$spaceUid/form/$sectionId",
								"preserve",
							)) &&
					isMatching(
						{
							projectId: project.projectId,
							spaceUid: value.uid,
						},
						location.params,
					),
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
		canSave: session.canSave && validationIssues.length === 0,
		retainDraft: session.retainDraft,
		saving,
		saveFn,
		error,
		issues: validationIssues.filter(
			(issue) => attemptedSave || touchedFields.has(String(issue.path[0])),
		),
	};
};
