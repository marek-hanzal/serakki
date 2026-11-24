// long-file: 451 lines; one catalog-entry draft: local edits, the failed-Save record with its live validation, the exclusive save/delete commit through a config replacement or the entry's own write, and leave-guard registration share one draft session.
import type { ParsedLocation } from "@tanstack/react-router";
import { Cause, type Effect } from "effect";
import { useCallback, useMemo, useState } from "react";
import { isMatching, match, P } from "ts-pattern";
import type { z } from "zod";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readStudioProjectSourceFx } from "~studio/authoring-session/fx/readStudioProjectSourceFx";
import { useStudioDraftSession } from "~studio/authoring-session/ui/useStudioDraftSession";
import { useStudioDraftWrite } from "~studio/authoring-session/ui/useStudioDraftWrite";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { equalProjectValueFn } from "~studio/project-authoring/fn/equalProjectValueFn";
import { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readStudioFormValidationMessageFn } from "~studio/studio-control/fn/readStudioFormValidationMessageFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { useExclusiveAction } from "~studio/studio-control/ui/useExclusiveAction";

interface CatalogEntryIdentity {
	readonly uid: number;
}

interface SaveAttempt<Draft, Value> {
	/** Failed Saves over this draft's lifetime; each one is a distinct focus request. */
	readonly attempt: number;
	/** The latest failed Save's parse; absent before it and after Save or Discard. */
	readonly rejected?: {
		readonly value: Draft;
		readonly schema: z.ZodType<Value>;
		readonly issues: ReadonlyArray<StudioFormValidationIssue>;
	};
}

/** Collection-level issues keep their schema-authored message; fields read a correction instruction. */
const readSaveIssuesFn = (
	issues: ReadonlyArray<
		readStudioFormValidationMessageFn.Issue & Pick<StudioFormValidationIssue, "path">
	>,
): ReadonlyArray<StudioFormValidationIssue> =>
	issues.map((issue) => ({
		message:
			issue.origin === "array" ? issue.message : readStudioFormValidationMessageFn(issue),
		path: issue.path,
	}));

export namespace useStudioCatalogEntryDraft {
	/** How Save, and Delete as an `undefined` replacement, commit against the confirmed source. */
	export type Write<Value> =
		| {
				/** Replaces only this entry in the confirmed config. */
				readonly replaceConfigFn: (
					project: ProjectPayloadSchema.Type,
					replacement: Value | undefined,
				) => GameConfigSchema.Type;
				readonly writeFx?: never;
		  }
		| {
				/** Saves through the entry's own command; such an entry has no draft Delete. */
				readonly writeFx: (request: {
					readonly source: ProjectPayloadSchema.Type;
					readonly expectedRevision: number;
					readonly value: Value;
				}) => Effect.Effect<unknown, unknown, unknown>;
				readonly replaceConfigFn?: never;
		  };
	/** `Value` is what Save parses the local draft into; a draft may hold incomplete field values. */
	export type Props<Draft extends CatalogEntryIdentity, Value = Draft> = Write<Value> & {
		readonly commandName: string;
		readonly uid: Draft["uid"];
		readonly isNew: boolean;
		readonly fallback: Draft;
		readonly schema: z.ZodType<Value>;
		readonly readDefinitionFn: (project: ProjectPayloadSchema.Type) => Draft | undefined;
		readonly listLocation: ParsedLocation;
		readonly detailLocation: ParsedLocation;
		readonly route: useStudioUnsavedChangesRegistration.Route;
		/** Explicit Save/Discard exits the editor; leave-guard callbacks retain their own destination. */
		readonly returnToDetail?: boolean;
		/** Runs when the save schema rejects a Save, with its record and draft; that Save settles after it. */
		readonly onInvalidSaveFn?: (submission: Submission, value: Draft) => Promise<void>;
	};
	/** The latest failed Save and its issues; an edit retires the issues, so typing never moves focus. */
	export interface Submission {
		readonly attempt: number;
		readonly issues: ReadonlyArray<StudioFormValidationIssue>;
	}
	export interface State {
		readonly isNew: boolean;
		readonly dirty: boolean;
		readonly pending: boolean;
		readonly missing: boolean;
		readonly canSave: boolean;
		readonly error?: unknown;
		readonly confirmation?: useStudioDraftSession.Confirmation;
		readonly saveFn: () => Promise<boolean>;
		readonly deleteFn: () => Promise<boolean>;
		readonly discardFn: () => void;
	}
	export interface Output<Draft extends CatalogEntryIdentity> extends State {
		readonly value: Draft;
		/** Empty before the first failed Save; from then on, the current draft's issues under the current schema. */
		readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
		/** Focus requests follow only this, never the live `validationIssues`. */
		readonly submission: Submission;
		readonly editFn: (change: Partial<Omit<Draft, "uid">>) => void;
		/** Composes successive edits from the latest local draft, e.g. pointer strokes or toggles. */
		readonly updateFn: (update: (current: Draft) => Draft) => void;
	}
}

/** Incomplete drafts stay local; parsed values replace only their entry in the confirmed Project. */
export const useStudioCatalogEntryDraft = <Draft extends CatalogEntryIdentity, Value = Draft>(
	props: useStudioCatalogEntryDraft.Props<Draft, Value>,
): useStudioCatalogEntryDraft.Output<Draft> => {
	const {
		commandName,
		uid,
		isNew,
		fallback,
		schema,
		readDefinitionFn,
		replaceConfigFn,
		writeFx,
		listLocation,
		detailLocation,
		route,
		returnToDetail = false,
		onInvalidSaveFn,
	} = props;
	const project = useStudioProject();
	const identity = `${commandName}:${project.projectId}:${uid}`;
	const navigation = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `${identity}:${isNew}`,
	});
	const definition = readDefinitionFn(project);
	const canonical = definition ?? fallback;
	const [draft, setDraftFn] = useState<Draft>();
	const [error, setErrorFn] = useState<unknown>();
	// A failed Save keeps feedback live until the draft is saved or discarded.
	const [saveAttempt, setSaveAttemptFn] = useState<SaveAttempt<Draft, Value>>({
		attempt: 0,
	});
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const action = useExclusiveAction<{
		readonly kind: "save" | "delete";
		readonly value: Draft;
	}>();
	const value = draft ?? action.active?.value ?? canonical;
	const { rejected } = saveAttempt;
	// Revalidation follows the draft value and its (possibly project-relative) schema, not renders;
	// the failed Save's own parse stands until either changes.
	const validationIssues = useMemo(() => {
		if (rejected === undefined) return [];
		if (rejected.value === value && rejected.schema === schema) return rejected.issues;
		return readSaveIssuesFn(schema.safeParse(value).error?.issues ?? []);
	}, [
		rejected,
		schema,
		value,
	]);
	const submission = useMemo(
		() => ({
			attempt: saveAttempt.attempt,
			issues: rejected?.value === value ? rejected.issues : [],
		}),
		[
			saveAttempt.attempt,
			rejected,
			value,
		],
	);
	const dirty = draft !== undefined;
	const missing = !isNew && definition === undefined;
	const pending = action.active !== null;
	const session = useStudioDraftSession({
		identity,
		token: project.revision,
		dirty,
		pending,
		missing,
	});
	const isCurrentFn = session.captureFn();
	const writeFn = useStudioDraftWrite({
		commandName,
		isCurrentFn,
	});
	const updateFn = useCallback(
		(update: (current: Draft) => Draft) => {
			if (!navigation.canActFn() || action.readActiveFn() !== null) return;
			setDraftFn((current) => {
				const next = {
					...update(current ?? canonical),
					uid,
				};
				return equalProjectValueFn(next, canonical) ? undefined : next;
			});
			setErrorFn(undefined);
		},
		[
			navigation.canActFn,
			action.readActiveFn,
			canonical,
			uid,
		],
	);
	const editFn = useCallback(
		(change: Partial<Omit<Draft, "uid">>) =>
			updateFn((current) => ({
				...current,
				...change,
			})),
		[
			updateFn,
		],
	);
	const clearDraftFn = useCallback(() => {
		setDraftFn(undefined);
		setErrorFn(undefined);
		setSaveAttemptFn(({ attempt }) => ({
			attempt,
		}));
		session.resetFn();
	}, [
		session.resetFn,
	]);
	const openListFn = useCallback(
		() => navigation.navigateFn(listLocation, true),
		[
			navigation.navigateFn,
			listLocation,
		],
	);
	const commitFn = useCallback(
		async (kind: "save" | "delete", canAdmitFn?: () => boolean) => {
			if (!isCurrentFn() || (canAdmitFn !== undefined && !canAdmitFn())) return false;
			const result = {
				kind,
				parsed: schema.safeParse(value),
			};
			if (
				isMatching(
					{
						kind: "save",
						parsed: {
							success: false,
						},
					},
					result,
				)
			) {
				const next = {
					attempt: saveAttempt.attempt + 1,
					rejected: {
						value,
						schema,
						issues: readSaveIssuesFn(result.parsed.error.issues),
					},
				};
				setSaveAttemptFn(next);
				await onInvalidSaveFn?.(
					{
						attempt: next.attempt,
						issues: next.rejected.issues,
					},
					value,
				);
				return false;
			}
			const replacement = match(result)
				.with(
					{
						kind: "save",
						parsed: P.select({
							success: true,
						}),
					},
					(parsed) => parsed.data,
				)
				.otherwise(() => undefined);
			const receipt = {
				kind,
				value,
			};
			if (!action.claimFn(receipt)) return false;
			setErrorFn(undefined);
			try {
				const saved = await session.saveWithConfirmationFn({
					canAdmitFn,
					source: {
						token: project.revision,
						value: project,
					},
					readSourceFn: async () => {
						const current = await writeFn(readStudioProjectSourceFx(project.projectId));
						if (!isNew && readDefinitionFn(current) === undefined)
							throw new ProjectOperationError({
								reason: "invalid-config",
								message: `This ${commandName} was deleted while you were editing. Your draft has not been saved.`,
							});
						return {
							token: current.revision,
							value: current,
						};
					},
					writeFn: ({ token, value: current }) => {
						const exists = readDefinitionFn(current) !== undefined;
						if (exists === isNew)
							throw new ProjectOperationError({
								reason: "invalid-config",
								message: exists
									? `A ${commandName} with this identity already exists.`
									: `This ${commandName} no longer exists.`,
							});
						if (replaceConfigFn !== undefined)
							return writeFn(
								saveProjectConfigFx({
									projectId: project.projectId,
									expectedRevision: token,
									config: replaceConfigFn(current, replacement),
								}),
							);
						if (writeFx === undefined || replacement === undefined)
							throw new Error(`A ${commandName} has no draft Delete.`);
						return writeFn(
							writeFx({
								source: current,
								expectedRevision: token,
								value: replacement,
							}),
						);
					},
				});
				if (!saved.saved || !isCurrentFn()) return false;
				session.settleFn(session.expectedTokenRef.current);
				setDraftFn(undefined);
				setSaveAttemptFn(({ attempt }) => ({
					attempt,
				}));
				if (kind === "delete") await openListFn();
				return true;
			} catch (cause) {
				if (isCurrentFn()) {
					if (
						cause instanceof ProjectOperationError ||
						cause instanceof ProjectRepositoryError
					)
						setErrorFn(cause);
					else setFailureFn(Cause.isCause(cause) ? cause : Cause.die(cause));
				}
				return false;
			} finally {
				action.releaseFn(receipt);
			}
		},
		[
			isCurrentFn,
			schema,
			value,
			saveAttempt.attempt,
			onInvalidSaveFn,
			action.claimFn,
			action.releaseFn,
			session.saveWithConfirmationFn,
			session.settleFn,
			session.expectedTokenRef,
			project,
			writeFn,
			isNew,
			readDefinitionFn,
			replaceConfigFn,
			writeFx,
			commandName,
			openListFn,
		],
	);
	const saveDraftFn = useCallback(
		(canAdmitFn?: () => boolean) => commitFn("save", canAdmitFn),
		[
			commitFn,
		],
	);
	const saveFn = useCallback(async () => {
		if (!navigation.canActFn()) return false;
		const saved = await saveDraftFn(navigation.canActFn);
		if (!saved || !isCurrentFn()) return saved;
		if (isNew || returnToDetail) await navigation.navigateFn(detailLocation, true);
		return saved;
	}, [
		navigation,
		saveDraftFn,
		isCurrentFn,
		isNew,
		returnToDetail,
		detailLocation,
	]);
	const deleteFn = useCallback(async () => {
		if (isNew || !navigation.canActFn()) return false;
		return commitFn("delete", navigation.canActFn);
	}, [
		isNew,
		navigation.canActFn,
		commitFn,
	]);
	const discardFn = useCallback(() => {
		if (!navigation.canActFn()) return;
		clearDraftFn();
		if (missing || (isNew && returnToDetail)) void openListFn();
		else if (returnToDetail) void navigation.navigateFn(detailLocation, true);
	}, [
		navigation.canActFn,
		clearDraftFn,
		missing,
		isNew,
		returnToDetail,
		navigation.navigateFn,
		detailLocation,
		openListFn,
	]);
	useStudioUnsavedChangesRegistration({
		id: identity,
		discardFn: clearDraftFn,
		isDirtyFn: session.isDirtyFn,
		// The leave prompt asks lazily, so a costly project-relative schema never runs per render.
		isValidFn: () => session.canSave && schema.safeParse(value).success,
		route,
		saveFn: saveDraftFn,
	});
	if (failure !== undefined) throw failure;
	return {
		value,
		validationIssues,
		submission,
		editFn,
		updateFn,
		isNew,
		dirty,
		pending,
		missing: missing && action.active?.kind !== "delete",
		canSave: session.canSave,
		error: validationIssues.length > 0 ? "Check the form before saving." : error,
		confirmation: session.confirmation,
		saveFn,
		deleteFn,
		discardFn,
	};
};
