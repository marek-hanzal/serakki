import type { z } from "zod";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { MusicPlaylistSchema } from "~/game-config/schema/MusicPlaylistSchema";
import { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioCatalogEntryIdentity } from "~studio/authoring-session/ui/useStudioCatalogEntryIdentity";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { replacePlaylistConfigFn } from "~studio/music-authoring/fn/replacePlaylistConfigFn";
import { PlaylistDraftSchema } from "~studio/music-authoring/schema/PlaylistDraftSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";

export namespace useStudioPlaylistFormController {
	export interface Props {
		readonly newUid?: number;
		readonly playlistUid?: number;
		readonly playlist?: z.infer<typeof MusicPlaylistSchema>;
		/** The View's Delete section binds the saved playlist on its View route. */
		readonly deleting?: boolean;
	}
	export interface Output extends useStudioCatalogEntryDraft.State {
		readonly playlistUid: number;
		readonly value: PlaylistDraftSchema.Type;
		readonly titleError?: string;
		readonly setTitleFn: (title: string) => void;
		readonly setDefaultFn: (isDefault: boolean) => void;
		readonly toggleTrackFn: (resourceUid: number) => void;
	}
}

/** Playlist fields and their exact Music record binding compose the shared routed draft lifetime. */
export const useStudioPlaylistFormController = ({
	playlistUid,
	newUid,
	playlist,
	deleting = false,
}: useStudioPlaylistFormController.Props): useStudioPlaylistFormController.Output => {
	const project = useStudioProject();
	const router = useRouter();
	const identity = useStudioCatalogEntryIdentity({
		uid: playlistUid,
		newUid,
		seedFn: (uid): PlaylistDraftSchema.Type => ({
			uid,
			title: "",
			tracks: [],
			isDefault: false,
		}),
	});
	const readDefinitionFn = useCallback(
		(current: ProjectPayloadSchema.Type): PlaylistDraftSchema.Type | undefined => {
			const music = current.config.music;
			const definition = music?.playlists[identity.uid];
			return definition === undefined
				? undefined
				: {
						...definition,
						uid: identity.uid,
						isDefault: music?.defaultPlaylistUid === identity.uid,
					};
		},
		[
			identity.uid,
		],
	);
	const replaceConfigFn = useCallback(
		(current: ProjectPayloadSchema.Type, replacement: PlaylistDraftSchema.Type | undefined) =>
			replacePlaylistConfigFn({
				config: serializeGameConfigFn(current.config),
				playlistUid: identity.uid,
				replacement,
			}),
		[
			identity.uid,
		],
	);
	const fallback = useMemo(
		() =>
			playlist === undefined
				? identity.seed
				: {
						...playlist,
						uid: identity.uid,
						isDefault: false,
					},
		[
			playlist,
			identity,
		],
	);
	const locations = useMemo(
		() => ({
			list: router.buildLocation({
				to: "/studio/$projectId/playlists",
				params: {
					projectId: project.projectId,
				},
			}),
			detail: router.buildLocation({
				to: "/studio/$projectId/playlists/$playlistUid/detail",
				params: {
					projectId: project.projectId,
					playlistUid: identity.uid,
				},
			}),
		}),
		[
			router,
			project.projectId,
			identity.uid,
		],
	);
	const definitionRoute = deleting
		? "/studio/$projectId/playlists/$playlistUid/detail"
		: "/studio/$projectId/playlists/$playlistUid/form";
	const draft = useStudioCatalogEntryDraft({
		commandName: "playlist",
		uid: identity.uid,
		isNew: identity.isNew,
		fallback,
		schema: PlaylistDraftSchema,
		readDefinitionFn,
		replaceConfigFn,
		listLocation: locations.list,
		detailLocation: locations.detail,
		route: {
			paths: [
				identity.isNew ? "/studio/$projectId/playlists/new" : definitionRoute,
			],
			params: identity.isNew
				? {
						projectId: project.projectId,
					}
				: {
						projectId: project.projectId,
						playlistUid: identity.uid,
					},
		},
		returnToDetail: !deleting,
	});
	return {
		playlistUid: identity.uid,
		value: draft.value,
		titleError: readStudioFormValidationErrorFn(draft.validationIssues, "title"),
		setTitleFn: (title) =>
			draft.editFn({
				title,
			}),
		setDefaultFn: (isDefault) =>
			draft.editFn({
				isDefault,
			}),
		toggleTrackFn: (resourceUid) =>
			draft.updateFn((current) => ({
				...current,
				tracks: current.tracks.includes(resourceUid)
					? current.tracks.filter((uid) => uid !== resourceUid)
					: [
							...current.tracks,
							resourceUid,
						],
			})),
		isNew: draft.isNew,
		dirty: draft.dirty,
		pending: draft.pending,
		missing: draft.missing,
		canSave: draft.canSave,
		error: draft.error,
		confirmation: draft.confirmation,
		saveFn: draft.saveFn,
		deleteFn: draft.deleteFn,
		discardFn: draft.discardFn,
	};
};
