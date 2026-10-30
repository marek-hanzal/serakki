import { useCallback, useState } from "react";
import { Cause, Effect } from "effect";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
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

export namespace useStudioMaterialFormController {
	export interface Props {
		readonly materialUid?: string;
		readonly material?: MaterialSchema.Type;
	}
	export interface Output {
		readonly materialUid: string;
		readonly material: MaterialSchema.Type;
		readonly editFn: (change: Partial<Omit<MaterialSchema.Type, "uid">>) => void;
		readonly validationError?: string;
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

/** One complete material draft retains its immutable identity and revision-pinned write boundary. */
export const useStudioMaterialFormController = ({
	materialUid,
	material,
}: useStudioMaterialFormController.Props): useStudioMaterialFormController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const [identity] = useState(() => {
		const uid =
			materialUid ??
			RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
		return {
			uid,
			isNew: materialUid === undefined,
			seed: material ?? {
				uid,
				title: "",
				artworkUid: "",
				roughness: {
					factor: 0.65,
				},
				metallic: {
					factor: 0,
				},
				specular: {
					factor: 1,
				},
			},
		};
	});
	const navigation = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `material:${identity.uid}:${identity.isNew}`,
	});
	const definition = project.config.materials.find(({ uid }) => uid === identity.uid);
	const canonical = definition ?? material ?? identity.seed;
	const [draft, setDraftFn] = useState<MaterialSchema.Type>();
	const [error, setErrorFn] = useState<unknown>();
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const action = useExclusiveAction<{
		readonly kind: "save" | "delete";
		readonly value: MaterialSchema.Type;
	}>();
	const value = draft ?? action.active?.value ?? canonical;
	const validation = MaterialSchema.safeParse(value);
	const dirty = draft !== undefined;
	const missing = !identity.isNew && definition === undefined;
	const pending = action.active !== null;
	const session = useStudioDraftSession({
		identity: `material:${project.projectId}:${identity.uid}`,
		token: project.revision,
		dirty,
		pending,
		missing,
	});
	const isCurrentFn = session.captureFn();
	const writeFn = useStudioDraftWrite({
		commandName: "material",
		isCurrentFn,
	});
	const editFn = useCallback(
		(change: Partial<Omit<MaterialSchema.Type, "uid">>) => {
			if (!navigation.canActFn() || action.readActiveFn() !== null) return;
			setDraftFn((current) => {
				const next = {
					...(current ?? canonical),
					...change,
					uid: identity.uid,
				};
				return equalProjectValueFn(next, canonical) ? undefined : next;
			});
			setErrorFn(undefined);
		},
		[
			navigation.canActFn,
			action.readActiveFn,
			canonical,
			identity.uid,
		],
	);
	const clearDraftFn = useCallback(() => {
		setDraftFn(undefined);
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
					to: "./materials",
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
			const parsed = MaterialSchema.safeParse(value);
			if (kind === "save" && !parsed.success) {
				setErrorFn(parsed.error.issues[0]?.message);
				return false;
			}
			const replacement = kind === "save" && parsed.success ? parsed.data : undefined;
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
						if (
							!identity.isNew &&
							!current.config.materials.some(({ uid }) => uid === identity.uid)
						)
							throw new ProjectOperationError({
								reason: "invalid-config",
								message:
									"This material was deleted while you were editing. Your draft has not been saved.",
							});
						return {
							token: current.revision,
							value: current,
						};
					},
					writeFn: ({ token, value: current }) => {
						const catalog = current.config.materials;
						const exists = catalog.some(({ uid }) => uid === identity.uid);
						if (exists === identity.isNew)
							throw new ProjectOperationError({
								reason: "invalid-config",
								message: exists
									? "A material with this identity already exists."
									: "This material no longer exists.",
							});
						let materials: MaterialSchema.Type[];
						if (replacement === undefined)
							materials = catalog.filter(({ uid }) => uid !== identity.uid);
						else if (identity.isNew)
							materials = [
								...catalog,
								replacement,
							];
						else
							materials = catalog.map((entry) =>
								entry.uid === identity.uid ? replacement : entry,
							);
						return writeFn(
							saveProjectConfigFx({
								projectId: project.projectId,
								expectedRevision: token,
								config: {
									...serializeGameConfigFn(current.config),
									materials,
								},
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
			value,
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
					to: "./materials/$materialUid/detail",
					params: {
						projectId: project.projectId,
						materialUid: identity.uid,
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
		id: `material:${project.projectId}:${identity.uid}`,
		discardFn: clearDraftFn,
		isDirtyFn: session.isDirtyFn,
		isValidFn: () => session.canSave && validation.success,
		ownsRouteFn: (location) =>
			location.routeId ===
				resolvePath(
					studioEntry,
					identity.isNew ? "./materials/new" : "./materials/$materialUid/detail",
					"preserve",
				) &&
			"projectId" in location.params &&
			location.params.projectId === project.projectId &&
			(identity.isNew ||
				("materialUid" in location.params && location.params.materialUid === identity.uid)),
		saveFn: saveDraftFn,
	});
	if (failure !== undefined) throw failure;
	return {
		materialUid: identity.uid,
		material: value,
		editFn,
		validationError: validation.success ? undefined : validation.error.issues[0]?.message,
		isNew: identity.isNew,
		dirty,
		pending,
		missing: missing && action.active?.kind !== "delete",
		canSave: session.canSave && validation.success,
		error,
		confirmation: session.confirmation,
		saveFn,
		deleteFn,
		discardFn,
	};
};
