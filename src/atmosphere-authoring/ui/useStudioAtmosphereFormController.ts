import { useCallback, useState } from "react";
import { Cause, Effect } from "effect";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import type { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useStudioDraftSession } from "~/authoring-session/ui/useStudioDraftSession";
import { useStudioDraftWrite } from "~/authoring-session/ui/useStudioDraftWrite";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import { useStudioUnsavedChangesRegistration } from "~/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { readStudioProjectSourceFx } from "~/authoring-session/fx/readStudioProjectSourceFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

export namespace useStudioAtmosphereFormController {
	export interface Props {
		readonly atmosphereUid?: string;
		readonly atmosphere?: AtmosphereSchema.Type;
	}
	export interface Output {
		readonly atmosphereUid: string;
		readonly title: string;
		readonly setTitleFn: (title: string) => void;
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
}

/** Only the name is a draft; immutable identity and peer definitions stay canonical. */
export const useStudioAtmosphereFormController = ({
	atmosphereUid,
	atmosphere,
}: useStudioAtmosphereFormController.Props): useStudioAtmosphereFormController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const [identity] = useState(() => ({
		uid:
			atmosphereUid ??
			RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx)),
		isNew: atmosphereUid === undefined,
	}));
	const navigation = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `atmosphere:${identity.uid}:${identity.isNew}`,
	});
	const definition = project.config.atmospheres.find(({ uid }) => uid === identity.uid);
	const canonicalTitle = definition?.title ?? atmosphere?.title ?? "";
	const [draftTitle, setDraftTitleFn] = useState<string>();
	const [error, setErrorFn] = useState<unknown>();
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const action = useExclusiveAction<{
		readonly kind: "save" | "delete";
		readonly title: string;
	}>();
	const title = draftTitle ?? action.active?.title ?? canonicalTitle;
	const dirty = draftTitle !== undefined;
	const missing = !identity.isNew && definition === undefined;
	const pending = action.active !== null;
	const session = useStudioDraftSession({
		identity: `atmosphere:${project.projectId}:${identity.uid}`,
		token: project.revision,
		dirty,
		pending,
		missing,
	});
	const isCurrentFn = session.captureFn();
	const writeFn = useStudioDraftWrite({
		commandName: "atmosphere",
		isCurrentFn,
	});
	const setTitleFn = useCallback(
		(next: string) => {
			if (!navigation.canActFn() || action.readActiveFn() !== null) return;
			setDraftTitleFn(next === canonicalTitle ? undefined : next);
			setErrorFn(undefined);
		},
		[
			navigation.canActFn,
			action.readActiveFn,
			canonicalTitle,
		],
	);
	const clearDraftFn = useCallback(() => {
		setDraftTitleFn(undefined);
		setErrorFn(undefined);
		session.resetFn();
	}, [
		session.resetFn,
	]);
	const openListFn = useCallback(
		() =>
			navigation.navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: "./atmospheres",
					params: {
						projectId: project.projectId,
					},
				}),
				true,
			),
		[
			navigation.navigateFn,
			router,
			studioEntry,
			project.projectId,
		],
	);
	const commitFn = useCallback(
		async (kind: "save" | "delete", canAdmitFn?: () => boolean) => {
			if (!isCurrentFn() || (canAdmitFn !== undefined && !canAdmitFn())) return false;
			const name = TitleSchema.safeParse(title);
			if (kind === "save" && !name.success) {
				setErrorFn(name.error.issues[0]?.message);
				return false;
			}
			const replacement =
				kind === "save" && name.success
					? {
							uid: identity.uid,
							title: name.data,
						}
					: undefined;
			const receipt = {
				kind,
				title,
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
						if (
							!identity.isNew &&
							!current.config.atmospheres.some(({ uid }) => uid === identity.uid)
						)
							throw new ProjectOperationError({
								reason: "invalid-config",
								message:
									"This atmosphere was deleted while you were editing. Your draft has not been saved.",
							});
						return {
							token: current.revision,
							value: current,
						};
					},
					writeFn: ({ token, value: current }) => {
						const catalog = current.config.atmospheres;
						const exists = catalog.some(({ uid }) => uid === identity.uid);
						if (exists === identity.isNew)
							throw new ProjectOperationError({
								reason: "invalid-config",
								message: exists
									? "An atmosphere with this identity already exists."
									: "This atmosphere no longer exists.",
							});
						let atmospheres: AtmosphereSchema.Type[];
						if (replacement === undefined)
							atmospheres = catalog.filter(({ uid }) => uid !== identity.uid);
						else if (identity.isNew)
							atmospheres = [
								...catalog,
								replacement,
							];
						else
							atmospheres = catalog.map((entry) =>
								entry.uid === identity.uid ? replacement : entry,
							);
						return writeFn(
							saveProjectConfigFx({
								projectId: project.projectId,
								expectedRevision: token,
								config: {
									...serializeGameConfigFn(current.config),
									atmospheres,
								},
							}),
						);
					},
				});
				if (!saved.saved || !isCurrentFn()) return false;
				session.settleFn(session.expectedTokenRef.current);
				setDraftTitleFn(undefined);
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
			title,
			identity,
			action.claimFn,
			action.releaseFn,
			session.saveWithConfirmationFn,
			session.settleFn,
			session.expectedTokenRef,
			project,
			writeFn,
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
		if (saved && isCurrentFn() && identity.isNew)
			await navigation.navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: "./atmospheres/$atmosphereUid/detail",
					params: {
						projectId: project.projectId,
						atmosphereUid: identity.uid,
					},
				}),
				true,
			);
		return saved;
	}, [
		navigation,
		saveDraftFn,
		isCurrentFn,
		identity,
		router,
		studioEntry,
		project.projectId,
	]);
	const deleteFn = useCallback(async () => {
		if (identity.isNew || !navigation.canActFn()) return false;
		return commitFn("delete", navigation.canActFn);
	}, [
		identity.isNew,
		navigation.canActFn,
		commitFn,
	]);
	const discardFn = useCallback(() => {
		if (!navigation.canActFn()) return;
		clearDraftFn();
		if (missing) void openListFn();
	}, [
		navigation.canActFn,
		clearDraftFn,
		missing,
		openListFn,
	]);
	useStudioUnsavedChangesRegistration({
		id: `atmosphere:${project.projectId}:${identity.uid}`,
		discardFn: clearDraftFn,
		isDirtyFn: session.isDirtyFn,
		isValidFn: () => session.canSave && TitleSchema.safeParse(title).success,
		ownsRouteFn: (location) =>
			location.routeId ===
				resolvePath(
					studioEntry,
					identity.isNew ? "./atmospheres/new" : "./atmospheres/$atmosphereUid/detail",
					"preserve",
				) &&
			"projectId" in location.params &&
			location.params.projectId === project.projectId &&
			(identity.isNew ||
				("atmosphereUid" in location.params &&
					location.params.atmosphereUid === identity.uid)),
		saveFn: saveDraftFn,
	});
	if (failure !== undefined) throw failure;
	return {
		atmosphereUid: identity.uid,
		title,
		setTitleFn,
		isNew: identity.isNew,
		dirty,
		pending,
		missing: missing && action.active?.kind !== "delete",
		canSave: session.canSave && TitleSchema.safeParse(title).success,
		error,
		confirmation: session.confirmation,
		saveFn,
		deleteFn,
		discardFn,
	};
};
