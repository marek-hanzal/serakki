// long-file: 416 lines; one playlist draft: track and default-playlist intent, conflict-checked save or delete and route-owned unsaved registration share one draft session.
import type { z } from "zod";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { Cause } from "effect";
import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { isMatching, match } from "ts-pattern";
import { useStudioDraftWrite } from "~studio/authoring-session/ui/useStudioDraftWrite";
import { readStudioProjectSourceFx } from "~studio/authoring-session/fx/readStudioProjectSourceFx";
import { useStudioDraftSession } from "~studio/authoring-session/ui/useStudioDraftSession";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { MusicPlaylistSchema } from "~/game-config/schema/MusicPlaylistSchema";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { equalProjectValueFn } from "~studio/project-authoring/fn/equalProjectValueFn";
import { saveProjectConfigFx } from "~studio/project-authoring/fx/saveProjectConfigFx";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useExclusiveAction } from "~studio/studio-control/ui/useExclusiveAction";

export namespace useStudioPlaylistFormController {
	export interface Draft extends z.infer<typeof MusicPlaylistSchema> {
		readonly isDefault: boolean;
	}
	export interface Props {
		readonly newUid?: number;
		readonly playlistUid?: number;
		readonly playlist?: z.infer<typeof MusicPlaylistSchema>;
	}
	export interface Output {
		readonly value: Draft;
		readonly setValueFn: Dispatch<SetStateAction<useStudioPlaylistFormController.Draft>>;
		readonly playlistUid: number;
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

/** Pins one playlist draft and its default assignment while preserving peer publications. */
export const useStudioPlaylistFormController = ({
	playlistUid,
	newUid,
	playlist,
}: useStudioPlaylistFormController.Props): useStudioPlaylistFormController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const [initial] = useState(() => {
		const uid = playlistUid ?? newUid;
		if (uid === undefined) throw new Error("New playlist routes require a reserved UID.");
		return {
			uid,
			isNew: playlistUid === undefined,
			value: playlist ?? {
				title: "",
				tracks: [],
			},
		};
	});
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
		([uid]) => Number(uid) === initial.uid,
	)?.[1];
	const source = useMemo(
		() => ({
			...(canonical ?? playlist ?? initial.value),
			isDefault: project.config.music?.defaultPlaylistUid === initial.uid,
		}),
		[
			canonical,
			playlist,
			initial.value,
			initial.uid,
			project.config.music?.defaultPlaylistUid,
		],
	);
	const [draft, setDraftFn] = useState<{
		readonly source: useStudioPlaylistFormController.Draft;
		readonly value: useStudioPlaylistFormController.Draft;
	}>();
	const [error, setErrorFn] = useState<unknown>();
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const { active, claimFn, releaseFn, readActiveFn } = useExclusiveAction<{
		readonly kind: "save" | "delete";
		readonly value: useStudioPlaylistFormController.Draft;
	}>();
	const pending = active !== null;
	const value = draft?.value ?? active?.value ?? source;
	const valid = MusicPlaylistSchema.safeParse({
		title: value.title,
		tracks: value.tracks,
	}).success;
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
	const runWriteFn = useStudioDraftWrite({
		commandName: "playlist",
		isCurrentFn,
	});
	const setValueFn = useCallback<Dispatch<SetStateAction<useStudioPlaylistFormController.Draft>>>(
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
			const parsed = match(kind)
				.with("save", () =>
					MusicPlaylistSchema.safeParse({
						title: value.title,
						tracks: value.tracks,
					}),
				)
				.otherwise(() => undefined);
			if (
				isMatching(
					{
						success: false,
					},
					parsed,
				)
			) {
				setErrorFn(parsed.error.issues[0]?.message);
				return false;
			}
			const replacement = match(parsed)
				.with(
					{
						success: true,
					},
					({ data }) => data,
				)
				.otherwise(() => undefined);
			const action = {
				kind,
				value,
			};
			if (!claimFn(action)) return false;
			setErrorFn(undefined);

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
						const defaultChanged =
							kind === "save" &&
							value.isDefault !== (draft?.source.isDefault ?? source.isDefault);
						const defaultPlaylistUid = match({
							changed: defaultChanged,
							selected: value.isDefault,
							currentUid: fresh.config.music?.defaultPlaylistUid,
						})
							.with(
								{
									changed: true,
									selected: true,
								},
								() => initial.uid,
							)
							.with(
								{
									changed: true,
									selected: false,
									currentUid: initial.uid,
								},
								() => undefined,
							)
							.otherwise(({ currentUid }) => currentUid);
						return runWriteFn(
							saveProjectConfigFx({
								projectId: project.projectId,
								expectedRevision: token,
								config: {
									...serializeGameConfigFn(fresh.config),
									music: {
										...(defaultPlaylistUid === undefined
											? {}
											: {
													defaultPlaylistUid,
												}),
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
			runWriteFn,
			value,
			draft?.source,
			source.isDefault,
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
			location.fullPath ===
				resolvePath(
					studioEntry,
					initial.isNew ? "./playlists/new" : "./playlists/$playlistUid/detail",
					"preserve",
				) &&
			isMatching(
				initial.isNew
					? {
							projectId: project.projectId,
						}
					: {
							projectId: project.projectId,
							playlistUid: initial.uid,
						},
				location.params,
			),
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
