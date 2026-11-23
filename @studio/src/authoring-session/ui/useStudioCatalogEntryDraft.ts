// long-file: 381 lines; one catalog-entry draft: local edits, validation, the exclusive save/delete commit and leave-guard registration share one draft session.
import type { ParsedLocation } from "@tanstack/react-router";
import { Cause } from "effect";
import { useCallback, useMemo, useState } from "react";
import { isMatching, match, P } from "ts-pattern";
import { z } from "zod";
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
import { readStudioFormIssuesFn } from "~studio/studio-control/fn/readStudioFormIssuesFn";
import { readStudioFormValidationMessageFn } from "~studio/studio-control/fn/readStudioFormValidationMessageFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { useExclusiveAction } from "~studio/studio-control/ui/useExclusiveAction";

interface CatalogEntryIdentity {
	readonly uid: number;
}

export namespace useStudioCatalogEntryDraft {
	/** `Value` is what Save parses the local draft into; a draft may hold incomplete field values. */
	export interface Props<Draft extends CatalogEntryIdentity, Value = Draft> {
		readonly commandName: string;
		readonly uid: Draft["uid"];
		readonly isNew: boolean;
		readonly fallback: Draft;
		readonly schema: z.ZodType<Value>;
		readonly readDefinitionFn: (project: ProjectPayloadSchema.Type) => Draft | undefined;
		readonly replaceConfigFn: (
			project: ProjectPayloadSchema.Type,
			replacement: Value | undefined,
		) => GameConfigSchema.Type;
		readonly listLocation: ParsedLocation;
		readonly detailLocation: ParsedLocation;
		readonly route: useStudioUnsavedChangesRegistration.Route;
		/** Explicit Save/Discard exits the editor; leave-guard callbacks retain their own destination. */
		readonly returnToDetail?: boolean;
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
		readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
		readonly editFn: (change: Partial<Omit<Draft, "uid">>) => void;
		/** Composes successive edits from the latest local draft, e.g. pointer strokes or toggles. */
		readonly updateFn: (update: (current: Draft) => Draft) => void;
	}
}

/** Save issues belong to the project-relative schema that found them; a new schema rechecks them. */
const readSaveIssuesFn = <Value>(
	rejected:
		| {
				readonly schema: z.ZodType<Value>;
				readonly issues: readonly z.core.$ZodIssue[];
		  }
		| undefined,
	schema: z.ZodType<Value>,
	value: unknown,
) => {
	if (rejected === undefined) return undefined;
	if (rejected.schema === schema) return rejected.issues;
	return schema.safeParse(value).error?.issues ?? [];
};

/** Incomplete drafts stay local; parsed values replace only their entry in the confirmed Project. */
export const useStudioCatalogEntryDraft = <Draft extends CatalogEntryIdentity, Value = Draft>({
	commandName,
	uid,
	isNew,
	fallback,
	schema,
	readDefinitionFn,
	replaceConfigFn,
	listLocation,
	detailLocation,
	route,
	returnToDetail = false,
}: useStudioCatalogEntryDraft.Props<Draft, Value>): useStudioCatalogEntryDraft.Output<Draft> => {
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
	const [rejected, setRejectedFn] = useState<{
		readonly schema: z.ZodType<Value>;
		readonly issues: readonly z.core.$ZodIssue[];
	}>();
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const action = useExclusiveAction<{
		readonly kind: "save" | "delete";
		readonly value: Draft;
	}>();
	const value = draft ?? action.active?.value ?? canonical;
	const saveIssues = useMemo(
		() => readSaveIssuesFn(rejected, schema, value),
		[
			rejected,
			schema,
			value,
		],
	);
	const validationIssues = readStudioFormIssuesFn({
		errors:
			saveIssues === undefined
				? undefined
				: {
						save: saveIssues,
					},
		readMessageFn: (issue) =>
			issue.origin === "array" ? issue.message : readStudioFormValidationMessageFn(issue),
	});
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
			setRejectedFn(undefined);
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
		setRejectedFn(undefined);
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
				setRejectedFn({
					schema,
					issues: result.parsed.error.issues,
				});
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
			setRejectedFn(undefined);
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
						return writeFn(
							saveProjectConfigFx({
								projectId: project.projectId,
								expectedRevision: token,
								config: replaceConfigFn(current, replacement),
							}),
						);
					},
				});
				if (!saved.saved || !isCurrentFn()) return false;
				session.settleFn(session.expectedTokenRef.current);
				setDraftFn(undefined);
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
