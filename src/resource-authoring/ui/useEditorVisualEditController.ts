import { resolvePath } from "@tanstack/react-router";
import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { readEditorProjectSourceFx } from "~/authoring-session/fx/readEditorProjectSourceFx";
import { isEditorWriteConflictFn } from "~/authoring-session/fn/isEditorWriteConflictFn";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import { Effect, Exit } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { editEditorVisualFx } from "~/resource-authoring/fx/editEditorVisualFx";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useEditorUnsavedChangesRegistration } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { useResourceUrl } from "~/authoring-session/ui/ResourceUrlSession";
import { useEditorDraftSession } from "~/authoring-session/ui/useEditorDraftSession";

interface EditEditorVisualCommandProps {
	readonly expectedRevision: number;
	readonly title: string;
	readonly file?: File;
	readonly resourceUid: string;
}

const validateEditorVisualTitleFx = Effect.fn("validateEditorVisualTitleFx")(function* ({
	title,
	type,
}: {
	readonly title: string;
	readonly type: "artwork" | "image";
}) {
	yield* Effect.try({
		try: () =>
			ResourceMetadataSchema.parse({
				title,
			}),
		catch: (cause) =>
			new ProjectOperationError({
				reason: "invalid-resource-title",
				message: `${type === "artwork" ? "Artwork" : "Image"} title must not be empty.`,
				cause,
			}),
	});
});

const editEditorVisualCommandAtom = Atom.family((projectId: string) => {
	const commandFn = (type: "artwork" | "image") =>
		RendererCommandRuntime.fn((props: EditEditorVisualCommandProps) =>
			editEditorVisualFx({
				...props,
				projectId,
				type,
			}),
		).pipe(Atom.setIdleTTL(0));
	return {
		artwork: commandFn("artwork"),
		image: commandFn("image"),
	};
});

export namespace useEditorVisualEditController {
	export interface Props {
		readonly filter: "all" | "unused" | "with-note";
		readonly query: string;
		readonly resourceUid: string;
		readonly type: "artwork" | "image";
	}

	export interface Output {
		readonly confirmation?: useEditorDraftSession.Confirmation;
		readonly titleError?: string;
		readonly currentUrl?: string;
		readonly dirty: boolean;
		readonly discardFn: () => Promise<void>;
		readonly error: unknown;
		readonly file?: File;
		readonly title: string;
		readonly projectId: string;
		readonly resourceFound: boolean;
		readonly retainDraft: boolean;
		readonly missing: boolean;
		readonly canSave: boolean;
		readonly saveFn: () => Promise<boolean>;
		readonly saving: boolean;
		readonly setFileFn: (file: File | undefined) => void;
		readonly setTitleFn: (resourceUid: string) => void;
	}
}

export const useEditorVisualEditController = ({
	filter,
	query,
	resourceUid,
	type,
}: useEditorVisualEditController.Props): useEditorVisualEditController.Output => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const admission = RendererRuntime.runSync(ProjectWriteAdmission);
	const resource = project.resources.find(
		(entry) => entry.uid === resourceUid && entry.type === type,
	);
	const currentUrl = useResourceUrl(resourceUid);
	const navigateFn = useNavigate();
	const commandAtom = editEditorVisualCommandAtom(project.projectId)[type];
	const result = useAtomValue(commandAtom);
	const mutateFn = useAtomSet(commandAtom, {
		mode: "promise",
	});
	const [baselineTitle, setBaselineTitleFn] = useState(resource?.title ?? "");
	const [title, setTitleStateFn] = useState(baselineTitle);
	const [file, setFileStateFn] = useState<File>();
	const [saving, setSavingFn] = useState(false);
	const pendingSaveRef = useRef<(() => boolean) | undefined>(undefined);
	const commandCurrentRef = useRef<(() => boolean) | undefined>(undefined);
	const dirty = title.trim() !== baselineTitle || file !== undefined;
	const session = useEditorDraftSession({
		identity: `${type}:${project.projectId}:${resourceUid}`,
		token: project.revision,
		dirty,
		pending: saving || result.waiting,
		missing: resource === undefined,
	});
	const {
		captureFn,
		saveWithConfirmationFn,
		resetFn: resetSessionFn,
		settleFn,
		isDirtyFn,
		canSave,
		retainDraft,
	} = session;
	useLayoutEffect(() => {
		if (retainDraft || resource === undefined) return;
		setBaselineTitleFn(resource.title ?? "");
		setTitleStateFn(resource.title ?? "");
	}, [
		resource?.title,
		retainDraft,
	]);
	const invalidateSaveFn = useCallback(() => {
		resetSessionFn();
		pendingSaveRef.current = undefined;
		setSavingFn(false);
	}, [
		resetSessionFn,
	]);
	const [titleError, setTitleErrorFn] = useState<string>();
	const setTitleFn = useCallback(
		(value: string) => {
			if (pendingSaveRef.current !== undefined || result.waiting) return;
			commandCurrentRef.current = undefined;
			session.clearErrorFn();
			setTitleStateFn(value);
			setTitleErrorFn(undefined);
		},
		[
			result.waiting,
			session.clearErrorFn,
		],
	);
	const setFileFn = useCallback(
		(value: File | undefined) => {
			if (pendingSaveRef.current !== undefined || result.waiting) return;
			commandCurrentRef.current = undefined;
			session.clearErrorFn();
			setFileStateFn(value);
		},
		[
			result.waiting,
			session.clearErrorFn,
		],
	);
	const showTitleErrorFn = useCallback((message: string) => {
		setTitleErrorFn(message);
		const focusInvalidFieldFn = () =>
			document.querySelector<HTMLElement>("input[data-ui-invalid='true']")?.focus();
		if (typeof requestAnimationFrame === "function") {
			requestAnimationFrame(focusInvalidFieldFn);
		} else {
			setTimeout(focusInvalidFieldFn, 0);
		}
	}, []);
	const persistFn = useCallback(async () => {
		const isCurrentFn = captureFn();
		if (!isCurrentFn() || !isDirtyFn() || !canSave) return false;
		if (pendingSaveRef.current !== undefined || result.waiting) return false;
		pendingSaveRef.current = isCurrentFn;
		setSavingFn(true);
		try {
			const validation = await RendererRuntime.runPromise(
				validateEditorVisualTitleFx({
					title,
					type,
				}).pipe(
					Effect.match({
						onFailure: (issue) => ({
							issue,
						}),
						onSuccess: () => ({}),
					}),
				),
			);
			// Validation is outside the command Atom: a discarded draft must never submit later.
			if (!isCurrentFn()) return false;
			if ("issue" in validation) {
				showTitleErrorFn(validation.issue.message);
				return false;
			}
			setTitleErrorFn(undefined);
			const nextTitle = title.trim();
			try {
				commandCurrentRef.current = isCurrentFn;
				const attempt = await saveWithConfirmationFn({
					source: {
						token: project.revision,
						value: project,
					},
					readSourceFn: async () => {
						const fresh = await RendererRuntime.runPromise(
							readEditorProjectSourceFx(project.projectId),
						);
						if (
							!fresh.resources.some(
								(entry) => entry.uid === resourceUid && entry.type === type,
							)
						)
							throw new ProjectOperationError({
								reason: type === "artwork" ? "invalid-artwork" : "invalid-image",
								message: `This ${type} was deleted while you were editing. Your draft has not been saved.`,
							});
						return {
							token: fresh.revision,
							value: fresh,
						};
					},
					writeFn: ({ token }) =>
						mutateFn({
							expectedRevision: token,
							file,
							resourceUid,
							title: nextTitle,
						}),
				});
				if (!attempt.saved || !isCurrentFn()) return false;
				settleFn(attempt.value.revision);
			} catch (error) {
				if (!isCurrentFn()) return false;
				return false;
			}
			if (!isCurrentFn()) return false;
			setBaselineTitleFn(nextTitle);
			setTitleStateFn(nextTitle);
			setFileStateFn(undefined);
			return true;
		} finally {
			if (pendingSaveRef.current === isCurrentFn) {
				pendingSaveRef.current = undefined;
				if (isCurrentFn()) setSavingFn(false);
			}
		}
	}, [
		file,
		mutateFn,
		title,
		captureFn,
		isDirtyFn,
		canSave,
		saveWithConfirmationFn,
		project,
		settleFn,
		resourceUid,
		result.waiting,
		showTitleErrorFn,
		type,
	]);
	const saveFn = useCallback(async () => {
		const isCurrentFn = captureFn();
		if (!(await persistFn()) || !isCurrentFn() || admission.isNavigationBlockedFn())
			return false;
		await navigateFn({
			from: studioEntry,
			to:
				type === "artwork"
					? "./artwork/$resourceUid/detail/overview"
					: "./images/$resourceUid/detail/overview",
			params: {
				projectId: project.projectId,
				resourceUid,
			},
			search: {
				filter,
				query,
			},
			replace: true,
		});
		return true;
	}, [
		studioEntry,
		admission,
		captureFn,
		filter,
		navigateFn,
		resourceUid,
		persistFn,
		project.projectId,
		query,
		type,
	]);
	const resetDraftFn = useCallback(() => {
		invalidateSaveFn();
		setBaselineTitleFn(resource?.title ?? "");
		setTitleStateFn(resource?.title ?? "");
		setFileStateFn(undefined);
		setTitleErrorFn(undefined);
	}, [
		invalidateSaveFn,
		resource?.title,
	]);
	const discardFn = useCallback(async () => {
		if (pendingSaveRef.current !== undefined || result.waiting) return;
		resetDraftFn();
		if (resource === undefined) {
			await navigateFn({
				from: studioEntry,
				to: type === "artwork" ? "./artwork" : "./images",
				params: {
					projectId: project.projectId,
				},
				search: {
					filter,
					query,
				},
				replace: true,
			});
			return;
		}
		await navigateFn({
			from: studioEntry,
			to:
				type === "artwork"
					? "./artwork/$resourceUid/detail/overview"
					: "./images/$resourceUid/detail/overview",
			params: {
				projectId: project.projectId,
				resourceUid,
			},
			search: {
				filter,
				query,
			},
			replace: true,
		});
	}, [
		studioEntry,
		filter,
		navigateFn,
		project.projectId,
		query,
		resetDraftFn,
		resourceUid,
		resource,
		result.waiting,
		type,
	]);
	useEditorUnsavedChangesRegistration({
		discardFn: resetDraftFn,
		id: `${type}:${project.projectId}:${resourceUid}`,
		isDirtyFn,
		isValidFn: async () =>
			canSave &&
			Exit.isSuccess(
				await RendererRuntime.runPromiseExit(
					validateEditorVisualTitleFx({
						title,
						type,
					}),
				),
			),
		ownsRouteFn: (location) =>
			location.routeId ===
				(type === "artwork"
					? resolvePath(studioEntry, "./artwork/$resourceUid/edit", "preserve")
					: resolvePath(studioEntry, "./images/$resourceUid/edit", "preserve")) &&
			"projectId" in location.params &&
			location.params.projectId === project.projectId &&
			"resourceUid" in location.params &&
			location.params.resourceUid === resourceUid,
		saveFn: persistFn,
	});
	const settledError = RendererRuntime.runSync(readSettledAsyncResultErrorFx(result));
	const persistenceError =
		commandCurrentRef.current?.() === true && !isEditorWriteConflictFn(settledError)
			? settledError
			: undefined;
	const error =
		titleError === undefined ? (session.error ?? persistenceError) : `Title: ${titleError}`;
	const resourceFound = resource !== undefined;

	return {
		confirmation: session.confirmation,
		titleError,
		currentUrl,
		dirty,
		discardFn,
		error,
		file,
		title,
		projectId: project.projectId,
		resourceFound,
		retainDraft,
		missing: resource === undefined,
		canSave,
		saveFn,
		saving: saving || result.waiting,
		setFileFn,
		setTitleFn,
	};
};
