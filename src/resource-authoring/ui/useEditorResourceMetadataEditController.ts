import { resolvePath } from "@tanstack/react-router";
import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { readEditorProjectSourceFx } from "~/authoring-session/fx/readEditorProjectSourceFx";
import { useRouter } from "@tanstack/react-router";
import { useEditorFormNavigation } from "~/authoring-shell/ui/useEditorFormNavigation";
import { useCallback, useRef, useState, type RefObject } from "react";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { saveEditorResourceMetadataFx } from "~/game-config-resource/fx/saveEditorResourceMetadataFx";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorUnsavedChangesRegistration } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import { useEditorDraftSession } from "~/authoring-session/ui/useEditorDraftSession";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { useEditorResourceEditFocus } from "~/resource-authoring/ui/useEditorResourceEditFocus";

interface TitleDraft {
	readonly source: ProjectResourceSchema.Type;
	readonly title: string;
}

/** Raw whitespace is editing intent only while its exact canonical source remains current. */
const readTitleDraftFn = (
	draft: TitleDraft | undefined,
	canonical: ProjectResourceSchema.Type | undefined,
	pending: boolean,
) => {
	if (draft === undefined) return;
	if (pending || draft.title.trim() !== (draft.source.title ?? "")) return draft;
	return draft.source === canonical ? draft : undefined;
};

export namespace useEditorResourceMetadataEditController {
	export interface Props {
		readonly resource: ProjectResourceSchema.Type;
		readonly type: "music" | "sfx";
	}
	export interface Output {
		readonly formRef: RefObject<HTMLElement | null>;
		readonly confirmation?: useEditorDraftSession.Confirmation;
		readonly title: string;
		readonly setTitleFn: (title: string) => void;
		readonly titleError?: string;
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

/** Owns a mounted resource-title draft; its original revision prevents overwriting a later metadata edit. */
export const useEditorResourceMetadataEditController = ({
	resource,
	type,
}: useEditorResourceMetadataEditController.Props): useEditorResourceMetadataEditController.Output => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const formRef = useRef<HTMLElement>(null);
	useEditorResourceEditFocus(formRef);
	const router = useRouter();
	const { canActFn, navigateFn } = useEditorFormNavigation({
		projectId: project.projectId,
		identity: `resource:${type}:${resource.uid}`,
	});
	const admission = RendererRuntime.runSync(ProjectWriteAdmission);
	const canonical = project.resources.find(
		(candidate) => candidate.uid === resource.uid && candidate.type === type,
	);
	const [storedDraft, setDraftFn] = useState<TitleDraft>();
	const [titleError, setTitleErrorFn] = useState<string>();
	const { active, claimFn, releaseFn, readActiveFn } = useExclusiveAction<"save">();
	const saving = active !== null;
	const draft = readTitleDraftFn(storedDraft, canonical, saving);
	const title = draft?.title ?? canonical?.title ?? resource.title ?? "";
	const dirty = draft !== undefined && title.trim() !== (draft.source.title ?? "");
	const session = useEditorDraftSession({
		identity: `resource:${project.projectId}:${type}:${resource.uid}`,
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
	const setTitleFn = useCallback(
		(value: string) => {
			if (!canActFn() || readActiveFn() !== null) return;
			setDraftFn((current) => {
				const source =
					readTitleDraftFn(current, canonical, false)?.source ?? canonical ?? resource;
				return value === (source.title ?? "")
					? undefined
					: {
							source,
							title: value,
						};
			});
			setTitleErrorFn(undefined);
			clearErrorFn();
		},
		[
			canActFn,
			canonical,
			resource,
			clearErrorFn,
			readActiveFn,
		],
	);
	const resetFn = useCallback(() => {
		resetSessionFn();
		setDraftFn(undefined);
		setTitleErrorFn(undefined);
	}, [
		resetSessionFn,
	]);
	const persistFn = useCallback(
		async (canAdmitFn?: () => boolean) => {
			const isCurrentFn = captureFn();
			if (!isCurrentFn() || !isDirtyFn() || !canSave || readActiveFn() !== null) return false;
			const parsed = ResourceMetadataSchema.safeParse({
				title,
			});
			if (!parsed.success) {
				setTitleErrorFn(parsed.error.issues[0]?.message);
				return false;
			}
			if (!claimFn("save")) return false;
			setTitleErrorFn(undefined);
			try {
				const attempt = await saveWithConfirmationFn({
					canAdmitFn,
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
								(entry) => entry.uid === resource.uid && entry.type === type,
							)
						)
							throw new ProjectOperationError({
								reason: "invalid-resource-title",
								message:
									"This audio was deleted while you were editing. Your draft has not been saved.",
							});
						return {
							token: fresh.revision,
							value: fresh,
						};
					},
					writeFn: ({ token }) =>
						RendererRuntime.runPromise(
							saveEditorResourceMetadataFx({
								projectId: project.projectId,
								expectedRevision: token,
								resourceUid: resource.uid,
								title: parsed.data.title,
							}),
						),
				});
				if (!attempt.saved || !isCurrentFn()) return false;
				settleFn(attempt.value.revision);
				setDraftFn(undefined);
				return true;
			} catch {
				return false;
			} finally {
				releaseFn("save");
			}
		},
		[
			captureFn,
			isDirtyFn,
			canSave,
			saveWithConfirmationFn,
			project,
			type,
			settleFn,
			title,
			project.projectId,
			resource.uid,
			claimFn,
			releaseFn,
			readActiveFn,
		],
	);
	const leaveFn = useCallback(async () => {
		if (admission.isNavigationBlockedFn()) return;
		if (canonical === undefined) {
			await navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: type === "music" ? "./music" : "./sfx",
					params: {
						projectId: project.projectId,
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
					type === "music"
						? "./music/$resourceUid/$sectionId"
						: "./sfx/$resourceUid/$sectionId",
				params: {
					projectId: project.projectId,
					resourceUid: resource.uid,
					sectionId: "view",
				},
			}),
			true,
		);
	}, [
		studioEntry,
		admission,
		router,
		navigateFn,
		project.projectId,
		resource.uid,
		canonical,
		type,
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
		leaveFn,
		resetFn,
		readActiveFn,
	]);
	useEditorUnsavedChangesRegistration({
		id: `resource:${project.projectId}:${resource.uid}`,
		discardFn: resetFn,
		isDirtyFn,
		isValidFn: () =>
			canSave &&
			ResourceMetadataSchema.safeParse({
				title,
			}).success,
		ownsRouteFn: (location) =>
			location.routeId ===
				(type === "music"
					? resolvePath(studioEntry, "./music/$resourceUid/$sectionId", "preserve")
					: resolvePath(studioEntry, "./sfx/$resourceUid/$sectionId", "preserve")) &&
			"sectionId" in location.params &&
			location.params.sectionId === "edit" &&
			"projectId" in location.params &&
			location.params.projectId === project.projectId &&
			"resourceUid" in location.params &&
			location.params.resourceUid === resource.uid,
		saveFn: persistFn,
	});
	return {
		formRef,
		confirmation: session.confirmation,
		title,
		setTitleFn,
		titleError,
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
