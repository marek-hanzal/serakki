import { resolvePath, useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readStudioProjectSourceFx } from "~/authoring-session/fx/readStudioProjectSourceFx";
import { useStudioDraftSession } from "~/authoring-session/ui/useStudioDraftSession";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioUnsavedChangesRegistration } from "~/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { MusicPlaylistSchema } from "~/game-config/schema/MusicPlaylistSchema";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

export namespace useStudioPlaylistFormController {
	export interface Props {
		readonly playlistUid?: string;
		readonly playlist?: MusicPlaylistSchema.Type;
	}
	export interface Output {
		readonly value: MusicPlaylistSchema.Type;
		readonly setValueFn: Dispatch<SetStateAction<MusicPlaylistSchema.Type>>;
		readonly playlistUid: string;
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

/** Pins one playlist draft while peer playlists and the global pool keep their canonical owners. */
export const useStudioPlaylistFormController = ({
	playlistUid,
	playlist,
}: useStudioPlaylistFormController.Props): useStudioPlaylistFormController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const [initial] = useState(() => ({
		uid: playlistUid ?? RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (fx) => fx)),
		isNew: playlistUid === undefined,
		value: playlist ?? {
			title: "",
			tracks: [],
		},
	}));
	const { canActFn, navigateFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `playlist:${initial.uid}:${initial.isNew}`,
	});
	const returnToListFn = useCallback(
		() =>
			navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: "./playlists",
					params: {
						projectId: project.projectId,
					},
				}),
				true,
			),
		[
			navigateFn,
			router,
			studioEntry,
			project.projectId,
		],
	);
	const canonical = Object.entries(project.config.music?.playlists ?? {}).find(
		([uid]) => uid === initial.uid,
	)?.[1];
	const source = canonical ?? playlist ?? initial.value;
	const [draft, setDraftFn] = useState<{
		readonly source: MusicPlaylistSchema.Type;
		readonly value: MusicPlaylistSchema.Type;
	}>();
	const [error, setErrorFn] = useState<unknown>();
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const { active, claimFn, releaseFn, readActiveFn } = useExclusiveAction<{
		readonly kind: "save" | "delete";
		readonly value: MusicPlaylistSchema.Type;
	}>();
	const pending = active !== null;
	const value = draft?.value ?? active?.value ?? source;
	const valid = MusicPlaylistSchema.safeParse(value).success;
	const dirty = draft !== undefined;
	const missing = !initial.isNew && canonical === undefined;
	const session = useStudioDraftSession({
		identity: JSON.stringify([
			project.projectId,
			"playlist",
			initial.uid,
		]),
		token: project.revision,
		dirty,
		pending,
		missing,
	});
	const isCurrentFn = session.captureFn();
	const setValueFn = useCallback<Dispatch<SetStateAction<MusicPlaylistSchema.Type>>>(
		(next) => {
			if (!canActFn() || readActiveFn() !== null) return;
			setErrorFn(undefined);
			setDraftFn((current) => {
				const baseline = current?.source ?? source;
				const value = typeof next === "function" ? next(current?.value ?? source) : next;
				return equalProjectValueFn(value, baseline)
					? undefined
					: {
							source: baseline,
							value,
						};
			});
		},
		[
			canActFn,
			readActiveFn,
			source,
		],
	);
	const discardDraftFn = useCallback(() => {
		session.resetFn();
		setDraftFn(undefined);
		setErrorFn(undefined);
	}, [
		session.resetFn,
	]);
	const runCommandFn = useCallback(
		async (kind: "save" | "delete", canAdmitFn?: () => boolean) => {
			if (!isCurrentFn() || (canAdmitFn !== undefined && !canAdmitFn())) return false;
			let replacement: MusicPlaylistSchema.Type | undefined;
			if (kind === "save") {
				const parsed = MusicPlaylistSchema.safeParse(value);
				if (!parsed.success) {
					setErrorFn(parsed.error.issues[0]?.message);
					return false;
				}
				replacement = parsed.data;
			}
			const action = {
				kind,
				value,
			};
			if (!claimFn(action)) return false;
			setErrorFn(undefined);
			// Unwrap only isolated expected rejections so the shared draft owner can recognize CAS conflicts.
			const runWriteFn = async <A, E>(fx: Effect.Effect<A, E, unknown>): Promise<A> => {
				const exit = await RendererRuntime.runPromiseExit(fx);
				if (Exit.isSuccess(exit)) return exit.value;
				const exact = readExactCauseFailureFn(exit.cause);
				if (
					Option.isSome(exact) &&
					(exact.value instanceof ProjectRepositoryError ||
						exact.value instanceof ProjectOperationError)
				) {
					throw exact.value;
				}
				if (!isCurrentFn() && !Cause.hasInterruptsOnly(exit.cause))
					console.error("Retired playlist command failed.", exit.cause);
				throw exit.cause;
			};
			try {
				const attempt = await session.saveWithConfirmationFn({
					canAdmitFn,
					source: {
						token: project.revision,
						value: project,
					},
					readSourceFn: async () => {
						const fresh = await runWriteFn(
							readStudioProjectSourceFx(project.projectId),
						);
						if (
							!initial.isNew &&
							!Object.hasOwn(fresh.config.music?.playlists ?? {}, initial.uid)
						)
							throw new ProjectOperationError({
								reason: "invalid-config",
								message:
									"This playlist was deleted while you were editing. Your draft has not been saved.",
							});
						return {
							token: fresh.revision,
							value: fresh,
						};
					},
					writeFn: ({ token, value: fresh }) => {
						const playlists = fresh.config.music?.playlists ?? {};
						const exists = Object.hasOwn(playlists, initial.uid);
						if (!initial.isNew && !exists)
							throw new ProjectOperationError({
								reason: "invalid-config",
								message:
									"This playlist was deleted while you were editing. Your draft has not been saved.",
							});
						if (initial.isNew && exists)
							throw new ProjectOperationError({
								reason: "invalid-config",
								message: "A playlist with this identity already exists.",
							});
						const next = {
							...playlists,
						};
						if (replacement === undefined) delete next[initial.uid];
						else next[initial.uid] = replacement;
						return runWriteFn(
							saveProjectConfigFx({
								projectId: project.projectId,
								expectedRevision: token,
								config: {
									...serializeGameConfigFn(fresh.config),
									music: {
										playlist: [],
										...fresh.config.music,
										playlists: next,
									},
								},
							}),
						);
					},
				});
				if (!attempt.saved || !isCurrentFn()) return false;
				session.settleFn(session.expectedTokenRef.current);
				setDraftFn(undefined);
				if (kind === "delete") await returnToListFn();
				return true;
			} catch (cause) {
				if (
					cause instanceof ProjectOperationError ||
					cause instanceof ProjectRepositoryError
				) {
					if (isCurrentFn()) setErrorFn(cause);
				} else if (isCurrentFn()) {
					setFailureFn(Cause.isCause(cause) ? cause : Cause.die(cause));
				}
				return false;
			} finally {
				releaseFn(action);
			}
		},
		[
			isCurrentFn,
			value,
			claimFn,
			releaseFn,
			session.saveWithConfirmationFn,
			session.settleFn,
			session.expectedTokenRef,
			project,
			initial,
			returnToListFn,
		],
	);
	const saveDraftFn = useCallback(
		() => runCommandFn("save"),
		[
			runCommandFn,
		],
	);
	const saveFn = useCallback(async () => {
		if (!canActFn()) return false;
		const saved = await runCommandFn("save", canActFn);
		if (saved && isCurrentFn() && initial.isNew)
			await navigateFn(
				router.buildLocation({
					from: studioEntry,
					to: "./playlists/$playlistUid/detail",
					params: {
						projectId: project.projectId,
						playlistUid: initial.uid,
					},
				}),
				true,
			);
		return saved;
	}, [
		canActFn,
		runCommandFn,
		isCurrentFn,
		navigateFn,
		router,
		studioEntry,
		project.projectId,
		initial.isNew,
		initial.uid,
	]);
	const deleteFn = useCallback(async () => {
		if (initial.isNew || !canActFn()) return false;
		return runCommandFn("delete", canActFn);
	}, [
		initial.isNew,
		canActFn,
		runCommandFn,
	]);
	useStudioUnsavedChangesRegistration({
		id: `playlist:${project.projectId}:${initial.uid}`,
		discardFn: discardDraftFn,
		isDirtyFn: session.isDirtyFn,
		isValidFn: () => session.canSave && valid,
		ownsRouteFn: (location) =>
			location.routeId ===
				resolvePath(
					studioEntry,
					initial.isNew ? "./playlists/new" : "./playlists/$playlistUid/detail",
					"preserve",
				) &&
			"projectId" in location.params &&
			location.params.projectId === project.projectId &&
			(initial.isNew ||
				("playlistUid" in location.params && location.params.playlistUid === initial.uid)),
		saveFn: saveDraftFn,
	});
	if (failure !== undefined) throw failure;
	return {
		value,
		setValueFn,
		playlistUid: initial.uid,
		isNew: initial.isNew,
		dirty,
		pending,
		// Own deletion keeps the last view until the list navigation commits.
		missing: missing && active?.kind !== "delete",
		canSave: session.canSave && valid,
		error,
		confirmation: session.confirmation,
		saveFn,
		deleteFn,
		discardFn: () => {
			if (!canActFn()) return;
			discardDraftFn();
			if (missing) void returnToListFn();
		},
	};
};
