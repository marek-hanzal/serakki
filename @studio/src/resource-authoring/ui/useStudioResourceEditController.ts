// long-file: 511 lines; one resource edit draft: title and Artwork/Image file intent, title validation focus, the per-type write, return and leave routes, conflict-checked save and its Cause routing share one draft session.
import type { z } from "zod";
import { useRouter } from "@tanstack/react-router";
import { Cause } from "effect";
import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from "react";

import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { readStudioProjectSourceFx } from "~studio/authoring-session/fx/readStudioProjectSourceFx";
import { useStudioDraftSession } from "~studio/authoring-session/ui/useStudioDraftSession";
import { useStudioDraftWrite } from "~studio/authoring-session/ui/useStudioDraftWrite";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { saveStudioResourceMetadataFx } from "~studio/game-config-resource/fx/saveStudioResourceMetadataFx";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { readStudioResourceListTargetFn } from "~studio/resource-authoring/fn/readStudioResourceListTargetFn";
import { editStudioVisualFx } from "~studio/resource-authoring/fx/editStudioVisualFx";
import { readStudioFormValidationMessageFn } from "~studio/studio-control/fn/readStudioFormValidationMessageFn";
import { focusStudioFieldFx } from "~studio/studio-control/fx/focusStudioFieldFx";
import { useExclusiveAction } from "~studio/studio-control/ui/useExclusiveAction";

type ResourceType = Exclude<ResourceTypeSchema.Type, "material">;

/** File intent reaches only the types whose Save writes a replacement body. */
interface ReplacementByType {
	readonly artwork: useStudioResourceEditController.Replacement;
	readonly image: useStudioResourceEditController.Replacement;
	readonly music: undefined;
	readonly sfx: undefined;
}

interface ResourceDraft {
	readonly identity: string;
	readonly source: z.infer<typeof ResourceProjectionSchema> | undefined;
	readonly title: string;
	readonly file?: File;
}

/** Only authored or pending intent pins its source; raw whitespace alone follows a newer canonical source. */
const readDraftFn = (
	draft: ResourceDraft | undefined,
	identity: string,
	canonical: z.infer<typeof ResourceProjectionSchema> | undefined,
	pending: boolean,
) => {
	if (draft?.identity !== identity) return;
	if (pending || draft.file !== undefined || draft.title.trim() !== (draft.source?.title ?? ""))
		return draft;
	return draft.source === canonical ? draft : undefined;
};

/** A fresh source without the resource ends Save with its type's operation reason. */
const DeletedResource = {
	artwork: {
		reason: "invalid-artwork",
		noun: "artwork",
	},
	image: {
		reason: "invalid-image",
		noun: "image",
	},
	music: {
		reason: "invalid-resource-title",
		noun: "audio",
	},
	sfx: {
		reason: "invalid-resource-title",
		noun: "audio",
	},
} as const satisfies Record<
	ResourceType,
	{
		readonly reason: ProjectOperationError["reason"];
		readonly noun: string;
	}
>;

/** The edit visit whose destinations keep this draft mounted. */
const readEditRouteFn = (
	type: ResourceType,
	projectId: string,
	resourceUid: IdSchema.Type,
): useStudioUnsavedChangesRegistration.Route => {
	switch (type) {
		case "artwork":
		case "image":
			return {
				paths: [
					type === "artwork"
						? "/studio/$projectId/artwork/$resourceUid/edit"
						: "/studio/$projectId/images/$resourceUid/edit",
				],
				params: {
					projectId,
					resourceUid,
				},
			};
		case "music":
		case "sfx":
			return {
				paths: [
					"/studio/$projectId/audio/$audioType/$resourceUid/$sectionId",
				],
				params: {
					projectId,
					audioType: type,
					resourceUid,
					sectionId: "edit",
				},
			};
		default:
			return type satisfies never;
	}
};

/** Save and Discard return to the read-only view of the resource. */
const readViewTargetFn = (type: ResourceType, projectId: string, resourceUid: IdSchema.Type) => {
	switch (type) {
		case "artwork":
		case "image":
			return {
				to:
					type === "artwork"
						? "/studio/$projectId/artwork/$resourceUid/detail/overview"
						: "/studio/$projectId/images/$resourceUid/detail/overview",
				params: {
					projectId,
					resourceUid,
				},
				search: true,
			} as const;
		case "music":
		case "sfx":
			return {
				to: "/studio/$projectId/audio/$audioType/$resourceUid/$sectionId",
				params: {
					projectId,
					audioType: type,
					resourceUid,
					sectionId: "view",
				},
			} as const;
		default:
			return type satisfies never;
	}
};

export namespace useStudioResourceEditController {
	export interface Props<Type extends ResourceType> {
		readonly resourceUid: IdSchema.Type;
		readonly type: Type;
	}
	/** A replacement body that Save writes together with the title. */
	export interface Replacement {
		readonly file?: File;
		readonly setFileFn: (file: File | undefined) => void;
	}
	export interface Output<Type extends ResourceType> {
		readonly formRef: RefObject<HTMLElement | null>;
		readonly confirmation?: useStudioDraftSession.Confirmation;
		readonly title: string;
		readonly setTitleFn: (title: string) => void;
		readonly titleError?: string;
		/** Present only for Artwork and Image, whose Save writes a replacement body. */
		readonly replacement: ReplacementByType[Type];
		readonly error: unknown;
		readonly dirty: boolean;
		readonly saving: boolean;
		readonly saveFn: () => Promise<boolean>;
		readonly discardFn: () => Promise<void>;
		readonly missing: boolean;
		readonly retainDraft: boolean;
		readonly canSave: boolean;
	}
}

/**
 * Owns one mounted resource title draft, with a replacement file for Artwork and Image, pinned to its
 * source revision. Expected rejections stay inline; any other write Cause reaches the error boundary.
 */
export const useStudioResourceEditController = <Type extends ResourceType>({
	resourceUid,
	type: typeKey,
}: useStudioResourceEditController.Props<Type>): useStudioResourceEditController.Output<Type> => {
	// The generic key only selects the Output; every decision narrows the plain union.
	const type: ResourceType = typeKey;
	const project = useStudioProject();
	const router = useRouter();
	const formRef = useRef<HTMLElement>(null);
	const admission = RendererRuntime.runSync(ProjectWriteAdmission);
	const identity = `resource:${project.projectId}:${type}:${resourceUid}`;
	const { canActFn, navigateFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity,
	});
	const canonical = project.resources.find(
		(candidate) => candidate.uid === resourceUid && candidate.type === type,
	);
	const [storedDraft, setDraftFn] = useState<ResourceDraft>();
	// Retire the departed entity's user intent; returning to it starts pristine.
	useLayoutEffect(() => {
		setDraftFn((current) => (current?.identity === identity ? current : undefined));
	}, [
		identity,
	]);
	const [titleValidation, setTitleValidationFn] = useState<{
		readonly identity: string;
		readonly message: string;
	}>();
	const titleError = titleValidation?.identity === identity ? titleValidation.message : undefined;
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const { active, claimFn, releaseFn, readActiveFn } = useExclusiveAction<"save">();
	const saving = active !== null;
	const draft = readDraftFn(storedDraft, identity, canonical, saving);
	const title = draft?.title ?? canonical?.title ?? "";
	const file = draft?.file;
	const dirty =
		draft !== undefined && (title.trim() !== (draft.source?.title ?? "") || file !== undefined);
	const session = useStudioDraftSession({
		identity,
		token: project.revision,
		dirty,
		pending: saving,
		missing: canonical === undefined,
	});
	const {
		captureFn,
		clearErrorFn,
		resetFn: resetSessionFn,
		settleFn,
		isDirtyFn,
		saveWithConfirmationFn,
		canSave,
		retainDraft,
	} = session;
	const isCurrentFn = captureFn();
	const runCommandFn = useStudioDraftWrite({
		commandName: type,
		isCurrentFn,
	});
	/** Returns false when a retired visit or a claimed Save refuses the change. */
	const changeDraftFn = useCallback(
		(change: { readonly title?: string; readonly file?: File | undefined }) => {
			if (!canActFn() || readActiveFn() !== null) return false;
			setDraftFn((current) => {
				const previous = readDraftFn(current, identity, canonical, false);
				const source = previous === undefined ? canonical : previous.source;
				const next = {
					title: previous?.title ?? canonical?.title ?? "",
					file: previous?.file,
					...change,
				};
				if (next.title === (source?.title ?? "") && next.file === undefined) return;
				return {
					identity,
					source,
					...next,
				};
			});
			clearErrorFn();
			return true;
		},
		[
			canActFn,
			readActiveFn,
			identity,
			canonical,
			clearErrorFn,
		],
	);
	const setTitleFn = useCallback(
		(value: string) => {
			if (
				changeDraftFn({
					title: value,
				})
			)
				setTitleValidationFn(undefined);
		},
		[
			changeDraftFn,
		],
	);
	const setFileFn = useCallback(
		(value: File | undefined) => {
			changeDraftFn({
				file: value,
			});
		},
		[
			changeDraftFn,
		],
	);
	useLayoutEffect(() => {
		const root = formRef.current;
		if (titleError === undefined || !canActFn() || root === null) return;
		const field = root.querySelector<HTMLInputElement>("input[data-ui-invalid='true']");
		if (field !== null)
			RendererRuntime.runSync(
				focusStudioFieldFx({
					root,
					field,
				}),
			);
		// Each failed validation owns one commit-time focus request; publications or closing a cover never replay it.
	}, [
		titleValidation,
	]);
	const resetFn = useCallback(() => {
		resetSessionFn();
		setDraftFn(undefined);
		setTitleValidationFn(undefined);
	}, [
		resetSessionFn,
	]);
	const persistFn = useCallback(
		async (canAdmitFn?: () => boolean) => {
			if (!isCurrentFn() || !isDirtyFn() || !canSave || readActiveFn() !== null) return false;
			const parsed = ResourceMetadataSchema.safeParse({
				title,
			});
			if (!parsed.success) {
				const issue = parsed.error.issues[0];
				setTitleValidationFn(
					issue === undefined
						? undefined
						: {
								identity,
								message: readStudioFormValidationMessageFn(issue),
							},
				);
				return false;
			}
			if (!claimFn("save")) return false;
			setTitleValidationFn(undefined);
			try {
				const attempt = await saveWithConfirmationFn({
					canAdmitFn,
					source: {
						token: project.revision,
						value: project,
					},
					readSourceFn: async () => {
						const fresh = await runCommandFn(
							readStudioProjectSourceFx(project.projectId),
						);
						if (
							!fresh.resources.some(
								(entry) => entry.uid === resourceUid && entry.type === type,
							)
						)
							throw new ProjectOperationError({
								reason: DeletedResource[type].reason,
								message: `This ${DeletedResource[type].noun} was deleted while you were editing. Your draft has not been saved.`,
							});
						return {
							token: fresh.revision,
							value: fresh,
						};
					},
					writeFn: ({ token }) => {
						const request = {
							projectId: project.projectId,
							expectedRevision: token,
							resourceUid,
							title: parsed.data.title,
						};
						switch (type) {
							case "artwork":
							case "image":
								return runCommandFn(
									editStudioVisualFx({
										...request,
										file,
										type,
									}),
								);
							case "music":
							case "sfx":
								return runCommandFn(saveStudioResourceMetadataFx(request));
							default:
								return type satisfies never;
						}
					},
				});
				if (!attempt.saved || !isCurrentFn()) return false;
				settleFn(attempt.value.revision);
				setDraftFn(undefined);
				return true;
			} catch (cause) {
				// The session keeps an expected rejection as its error; a retired Save drops it.
				if (
					isCurrentFn() &&
					!(
						cause instanceof ProjectOperationError ||
						cause instanceof ProjectRepositoryError
					)
				)
					setFailureFn(Cause.isCause(cause) ? cause : Cause.die(cause));
				return false;
			} finally {
				releaseFn("save");
			}
		},
		[
			isCurrentFn,
			isDirtyFn,
			canSave,
			readActiveFn,
			title,
			identity,
			claimFn,
			saveWithConfirmationFn,
			project,
			runCommandFn,
			resourceUid,
			type,
			file,
			settleFn,
			releaseFn,
		],
	);
	const leaveFn = useCallback(async () => {
		if (admission.isNavigationBlockedFn()) return;
		await navigateFn(
			router.buildLocation(
				canonical === undefined
					? readStudioResourceListTargetFn(type, project.projectId)
					: readViewTargetFn(type, project.projectId, resourceUid),
			),
			true,
		);
	}, [
		admission,
		navigateFn,
		router,
		canonical,
		type,
		project.projectId,
		resourceUid,
	]);
	const saveFn = useCallback(async () => {
		if (!canActFn()) return false;
		const isCurrentFn = captureFn();
		if (!(await persistFn(canActFn)) || !isCurrentFn() || admission.isNavigationBlockedFn())
			return false;
		await leaveFn();
		return true;
	}, [
		admission,
		canActFn,
		captureFn,
		leaveFn,
		persistFn,
	]);
	const discardFn = useCallback(async () => {
		if (!canActFn() || readActiveFn() !== null) return;
		resetFn();
		await leaveFn();
	}, [
		canActFn,
		readActiveFn,
		resetFn,
		leaveFn,
	]);
	useStudioUnsavedChangesRegistration({
		id: identity,
		discardFn: resetFn,
		isDirtyFn,
		isValidFn: () =>
			canSave &&
			ResourceMetadataSchema.safeParse({
				title,
			}).success,
		route: readEditRouteFn(type, project.projectId, resourceUid),
		saveFn: persistFn,
	});
	if (failure !== undefined) throw failure;
	const replacement = {
		file,
		setFileFn,
	};
	const replacementByType: ReplacementByType = {
		artwork: replacement,
		image: replacement,
		music: undefined,
		sfx: undefined,
	};
	return {
		formRef,
		confirmation: session.confirmation,
		title,
		setTitleFn,
		titleError,
		replacement: replacementByType[typeKey],
		error: session.error,
		dirty,
		saving,
		saveFn,
		discardFn,
		missing: canonical === undefined,
		retainDraft,
		canSave,
	};
};
