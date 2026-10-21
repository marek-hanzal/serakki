import { resolvePath } from "@tanstack/react-router";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { readStudioProjectSourceFx } from "~/authoring-session/fx/readStudioProjectSourceFx";
import { useRouter } from "@tanstack/react-router";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import { useCallback, useRef, useState, type RefObject } from "react";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { saveStudioResourceMetadataFx } from "~/game-config-resource/fx/saveStudioResourceMetadataFx";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioUnsavedChangesRegistration } from "~/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { useStudioDraftSession } from "~/authoring-session/ui/useStudioDraftSession";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { useStudioResourceEditFocus } from "~/resource-authoring/ui/useStudioResourceEditFocus";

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

export namespace useStudioResourceMetadataEditController {
	export interface Props {
		readonly resource: ProjectResourceSchema.Type;
		readonly type: "music" | "sfx";
	}
	export interface Output {
		readonly formRef: RefObject<HTMLElement | null>;
		readonly confirmation?: useStudioDraftSession.Confirmation;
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
export const useStudioResourceMetadataEditController = ({
	resource,
	type,
}: useStudioResourceMetadataEditController.Props): useStudioResourceMetadataEditController.Output => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const formRef = useRef<HTMLElement>(null);
	useStudioResourceEditFocus(formRef);
	const router = useRouter();
	const { canActFn, navigateFn } = useStudioFormNavigation({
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
	const session = useStudioDraftSession({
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
							readStudioProjectSourceFx(project.projectId),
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
							saveStudioResourceMetadataFx({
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
	useStudioUnsavedChangesRegistration({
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
