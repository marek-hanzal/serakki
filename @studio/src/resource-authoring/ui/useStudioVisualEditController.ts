// long-file: 506 lines; one Artwork/Image edit draft: title and file intent, title validation focus, conflict-checked save and route-owned unsaved registration share one draft session.
import type { z } from "zod";
import type { ArtworkCollectionFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCollectionFilterSchema";
import type { ImageCatalogFilterSchema } from "~studio/image-authoring/schema/ImageCatalogFilterSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import { resolvePath } from "@tanstack/react-router";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { readStudioProjectSourceFx } from "~studio/authoring-session/fx/readStudioProjectSourceFx";
import { isStudioWriteConflictFn } from "~studio/authoring-session/fn/isStudioWriteConflictFn";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { useRouter } from "@tanstack/react-router";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { Effect, Exit } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { editStudioVisualFx } from "~studio/resource-authoring/fx/editStudioVisualFx";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { readSettledAsyncResultErrorFx } from "~/primitive/fx/readSettledAsyncResultErrorFx";
import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import { useStudioDraftSession } from "~studio/authoring-session/ui/useStudioDraftSession";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { readTopOverlayFx } from "~/primitive/fx/readTopOverlayFx";

interface VisualDraft {
	readonly identity: string;
	readonly source: z.infer<typeof ResourceProjectionSchema> | undefined;
	readonly title: string;
	readonly file?: File;
}

/** Only an authored or pending draft pins a baseline across canonical publications. */
const readVisualDraftFn = (
	draft: VisualDraft | undefined,
	identity: string,
	resource: z.infer<typeof ResourceProjectionSchema> | undefined,
	pending: boolean,
) => {
	if (draft?.identity !== identity) return;
	if (pending || draft.file !== undefined || draft.title.trim() !== (draft.source?.title ?? ""))
		return draft;
	return draft.source === resource ? draft : undefined;
};

const validateStudioVisualTitleFx = Effect.fn("validateStudioVisualTitleFx")(function* ({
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

const editStudioVisualCommandAtom = Atom.family((projectId: string) => {
	const commandFn = (type: "artwork" | "image") =>
		RendererCommandRuntime.fn((props: Omit<editStudioVisualFx.Props, "projectId" | "type">) =>
			editStudioVisualFx({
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

export namespace useStudioVisualEditController {
	export interface Props {
		readonly filter: ArtworkCollectionFilterSchema.Type | ImageCatalogFilterSchema.Type;
		readonly query: string;
		readonly resourceUid: number;
		readonly type: "artwork" | "image";
	}

	export interface Output {
		readonly formRef: RefObject<HTMLDivElement | null>;
		readonly confirmation?: useStudioDraftSession.Confirmation;
		readonly titleError?: string;
		readonly currentUrl?: MediaUrl;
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
		readonly setTitleFn: (title: string) => void;
	}
}

export const useStudioVisualEditController = ({
	filter,
	query,
	resourceUid,
	type,
}: useStudioVisualEditController.Props): useStudioVisualEditController.Output => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const formRef = useRef<HTMLDivElement>(null);
	const admission = RendererRuntime.runSync(ProjectWriteAdmission);
	const resource = project.resources.find(
		(entry) => entry.uid === resourceUid && entry.type === type,
	);
	const currentUrl = useResourceUrl(resourceUid);
	const router = useRouter();
	const commandAtom = editStudioVisualCommandAtom(project.projectId)[type];
	const result = useAtomValue(commandAtom);
	const mutateFn = useAtomSet(commandAtom, {
		mode: "promise",
	});
	const identity = `${type}:${project.projectId}:${resourceUid}`;
	const { canActFn, navigateFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity,
	});
	const [storedDraft, setDraftFn] = useState<VisualDraft>();
	// Retire the departed entity's user intent; returning to it starts pristine.
	useLayoutEffect(() => {
		setDraftFn((current) => (current?.identity === identity ? current : undefined));
	}, [
		identity,
	]);
	const [saving, setSavingFn] = useState(false);
	const pendingSaveRef = useRef<(() => boolean) | undefined>(undefined);
	const commandCurrentRef = useRef<(() => boolean) | undefined>(undefined);
	const draft = readVisualDraftFn(storedDraft, identity, resource, saving || result.waiting);
	const title = draft?.title ?? resource?.title ?? "";
	const file = draft?.file;
	const dirty =
		draft !== undefined && (title.trim() !== (draft.source?.title ?? "") || file !== undefined);
	const session = useStudioDraftSession({
		identity,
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
	const invalidateSaveFn = useCallback(() => {
		resetSessionFn();
		pendingSaveRef.current = undefined;
		setSavingFn(false);
	}, [
		resetSessionFn,
	]);
	const [titleValidation, setTitleValidationFn] = useState<{
		readonly identity: string;
		readonly message: string;
	}>();
	const titleError = titleValidation?.identity === identity ? titleValidation.message : undefined;
	const setTitleFn = useCallback(
		(value: string) => {
			if (!canActFn() || pendingSaveRef.current !== undefined || result.waiting) return;
			commandCurrentRef.current = undefined;
			session.clearErrorFn();
			setDraftFn((current) => {
				const previous = readVisualDraftFn(current, identity, resource, false);
				const source = previous === undefined ? resource : previous.source;
				if (value === (source?.title ?? "") && previous?.file === undefined) return;
				return {
					identity,
					source,
					title: value,
					file: previous?.file,
				};
			});
			setTitleValidationFn(undefined);
		},
		[
			canActFn,
			result.waiting,
			session.clearErrorFn,
			identity,
			resource,
		],
	);
	const setFileFn = useCallback(
		(value: File | undefined) => {
			if (!canActFn() || pendingSaveRef.current !== undefined || result.waiting) return;
			commandCurrentRef.current = undefined;
			session.clearErrorFn();
			setDraftFn((current) => {
				const previous = readVisualDraftFn(current, identity, resource, false);
				const source = previous === undefined ? resource : previous.source;
				const title = previous?.title ?? resource?.title ?? "";
				if (title === (source?.title ?? "") && value === undefined) return;
				return {
					identity,
					source,
					title,
					file: value,
				};
			});
		},
		[
			canActFn,
			result.waiting,
			session.clearErrorFn,
			identity,
			resource,
		],
	);
	useLayoutEffect(() => {
		if (titleValidation === undefined || titleError === undefined || !canActFn()) return;
		const root = formRef.current;
		if (root === null) return;
		if (RendererRuntime.runSync(readTopOverlayFx(root.ownerDocument)) !== undefined) return;
		const target = root.querySelector<HTMLInputElement>("input[data-ui-invalid='true']");
		if (
			target === null ||
			!target.isConnected ||
			target.matches(":disabled") ||
			target.closest("[hidden], [inert]") !== null
		)
			return;
		target.focus();
		// Each failed validation owns one commit-time focus request; publications or closing a cover never replay it.
	}, [
		titleValidation,
	]);
	const persistFn = useCallback(
		async (canAdmitFn?: () => boolean) => {
			const isCurrentFn = captureFn();
			if (!isCurrentFn() || !isDirtyFn() || !canSave) return false;
			if (pendingSaveRef.current !== undefined || result.waiting) return false;
			pendingSaveRef.current = isCurrentFn;
			setSavingFn(true);
			try {
				const validation = await RendererRuntime.runPromise(
					validateStudioVisualTitleFx({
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
				if (!isCurrentFn() || canAdmitFn?.() === false) return false;
				if ("issue" in validation) {
					setTitleValidationFn({
						identity,
						message: validation.issue.message,
					});
					return false;
				}
				setTitleValidationFn(undefined);
				const nextTitle = title.trim();
				try {
					commandCurrentRef.current = isCurrentFn;
					const attempt = await saveWithConfirmationFn({
						canAdmitFn,
						source: {
							token: project.revision,
							value: project,
						},
						readSourceFn: async () => {
							const fresh = await RendererRuntime.runPromise(
								readStudioProjectSourceFx(project.projectId),
							);
							if (
								!fresh.resources.some(
									(entry) => entry.uid === resourceUid && entry.type === type,
								)
							)
								throw new ProjectOperationError({
									reason:
										type === "artwork" ? "invalid-artwork" : "invalid-image",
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
				setDraftFn(undefined);
				return true;
			} finally {
				if (pendingSaveRef.current === isCurrentFn) {
					pendingSaveRef.current = undefined;
					if (isCurrentFn()) setSavingFn(false);
				}
			}
		},
		[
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
			identity,
			type,
		],
	);
	const saveFn = useCallback(async () => {
		if (!canActFn()) return false;
		const isCurrentFn = captureFn();
		if (!(await persistFn(canActFn)) || !isCurrentFn() || admission.isNavigationBlockedFn())
			return false;
		await navigateFn(
			router.buildLocation({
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
			}),
			true,
		);
		return true;
	}, [
		studioEntry,
		admission,
		captureFn,
		filter,
		canActFn,
		router,
		navigateFn,
		resourceUid,
		persistFn,
		project.projectId,
		query,
		type,
	]);
	const resetDraftFn = useCallback(() => {
		invalidateSaveFn();
		setDraftFn(undefined);
		setTitleValidationFn(undefined);
	}, [
		invalidateSaveFn,
	]);
	const discardFn = useCallback(async () => {
		if (!canActFn() || pendingSaveRef.current !== undefined || result.waiting) return;
		resetDraftFn();
		if (resource === undefined) {
			await navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: type === "artwork" ? "./artwork" : "./images",
					params: {
						projectId: project.projectId,
					},
					search: {
						filter,
						query,
					},
				}),
				true,
			);
			return;
		}
		await navigateFn(
			router.buildLocation({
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
			}),
			true,
		);
	}, [
		studioEntry,
		filter,
		canActFn,
		router,
		navigateFn,
		project.projectId,
		query,
		resetDraftFn,
		resourceUid,
		resource,
		result.waiting,
		type,
	]);
	useStudioUnsavedChangesRegistration({
		discardFn: resetDraftFn,
		id: `${type}:${project.projectId}:${resourceUid}`,
		isDirtyFn,
		isValidFn: async () =>
			canSave &&
			Exit.isSuccess(
				await RendererRuntime.runPromiseExit(
					validateStudioVisualTitleFx({
						title,
						type,
					}),
				),
			),
		ownsRouteFn: (location) =>
			location.fullPath ===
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
		commandCurrentRef.current?.() === true && !isStudioWriteConflictFn(settledError)
			? settledError
			: undefined;
	const error =
		titleError === undefined ? (session.error ?? persistenceError) : `Title: ${titleError}`;
	const resourceFound = resource !== undefined;

	return {
		formRef,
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
