import { resolvePath, useRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { useCallback, useMemo, useState } from "react";
import { isMatching } from "ts-pattern";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioCatalogEntryDraft } from "~/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import type { GroupSchema } from "~/group/schema/GroupSchema";
import { GroupDraftSchema } from "~/group-authoring/schema/GroupDraftSchema";
import { replaceGroupConfigFn } from "~/group-authoring/fn/replaceGroupConfigFn";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { BlockerLocation } from "~/tss/type/BlockerLocation";

export namespace useStudioGroupFormController {
	export interface Props {
		readonly groupUid?: string;
		readonly group?: GroupSchema.Type;
		readonly deleting?: boolean;
	}
	export interface Output extends useStudioCatalogEntryDraft.State {
		readonly groupUid: string;
		readonly title: string;
		readonly titleError?: string;
		readonly setTitleFn: (title: string) => void;
		readonly members: readonly ItemSchema.Type[];
		readonly missingMemberUids: readonly string[];
		readonly includeItemFn: (item: ItemSchema.Type) => boolean;
		readonly addMemberFn: (itemUid: string) => void;
		readonly removeMemberFn: (itemUid: string) => void;
	}
}

/** One Group draft replaces only its identity in the latest confirmed catalogue. */
export const useStudioGroupFormController = ({
	groupUid,
	group,
	deleting = false,
}: useStudioGroupFormController.Props): useStudioGroupFormController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const [identity] = useState(() => {
		const uid =
			groupUid ??
			RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
		return {
			uid,
			isNew: groupUid === undefined,
			seed: group ?? {
				uid,
				title: "",
			},
		};
	});
	const readDefinitionFn = useCallback(
		(current: ProjectPayloadSchema.Type): GroupDraftSchema.Type | undefined => {
			const group = current.config.groups.find(({ uid }) => uid === identity.uid);
			return group === undefined
				? undefined
				: {
						...group,
						memberUids: Array.from(current.config.itemById.values())
							.filter((item) => item.groups?.includes(identity.uid))
							.map(({ uid }) => uid),
					};
		},
		[
			identity.uid,
		],
	);
	const replaceConfigFn = useCallback(
		(current: ProjectPayloadSchema.Type, replacement: GroupDraftSchema.Type | undefined) => {
			const result = replaceGroupConfigFn({
				config: serializeGameConfigFn(current.config),
				groupUid: identity.uid,
				replacement,
			});
			if (!result.success)
				throw new ProjectOperationError({
					reason: "invalid-config",
					message: result.message,
				});
			return result.config;
		},
		[
			identity.uid,
		],
	);
	const locations = useMemo(
		() => ({
			list: router.buildLocation({
				from: studioEntry,
				to: "./groups",
				params: {
					projectId: project.projectId,
				},
			}),
			detail: router.buildLocation({
				from: studioEntry,
				to: "./groups/$groupUid/detail",
				params: {
					projectId: project.projectId,
					groupUid: identity.uid,
				},
			}),
		}),
		[
			router,
			studioEntry,
			project.projectId,
			identity.uid,
		],
	);
	const definitionRoute = deleting ? "./groups/$groupUid/delete" : "./groups/$groupUid/form";
	const ownsRouteFn = useCallback(
		(location: BlockerLocation) =>
			location.routeId ===
				resolvePath(
					studioEntry,
					identity.isNew ? "./groups/new" : definitionRoute,
					"preserve",
				) &&
			isMatching(
				identity.isNew
					? {
							projectId: project.projectId,
						}
					: {
							projectId: project.projectId,
							groupUid: identity.uid,
						},
				location.params,
			),
		[
			studioEntry,
			identity.isNew,
			identity.uid,
			project.projectId,
			definitionRoute,
		],
	);
	const draft = useStudioCatalogEntryDraft({
		commandName: "group",
		uid: identity.uid,
		isNew: identity.isNew,
		fallback: {
			...(group ?? identity.seed),
			memberUids: Array.from(project.config.itemById.values())
				.filter((item) => item.groups?.includes(identity.uid))
				.map(({ uid }) => uid),
		},
		schema: GroupDraftSchema,
		readDefinitionFn,
		replaceConfigFn,
		listLocation: locations.list,
		detailLocation: locations.detail,
		ownsRouteFn,
		returnToDetail: !deleting,
	});
	const setTitleFn = useCallback(
		(title: string) =>
			draft.editFn({
				title,
			}),
		[
			draft.editFn,
		],
	);
	const memberUids = useMemo(
		() => new Set(draft.value.memberUids),
		[
			draft.value.memberUids,
		],
	);
	const members = useMemo(
		() =>
			draft.value.memberUids.flatMap((uid) => {
				const item = project.config.itemById.get(uid);
				return item === undefined
					? []
					: [
							item,
						];
			}),
		[
			draft.value.memberUids,
			project.config.itemById,
		],
	);
	const includeItemFn = useCallback(
		(item: ItemSchema.Type) => !memberUids.has(item.uid),
		[
			memberUids,
		],
	);

	return {
		groupUid: identity.uid,
		title: draft.value.title,
		titleError: readStudioFormValidationErrorFn(draft.validationIssues, "title"),
		setTitleFn,
		members,
		missingMemberUids: draft.value.memberUids.filter(
			(uid) => !project.config.itemById.has(uid),
		),
		includeItemFn,
		addMemberFn: (uid) => {
			if (!memberUids.has(uid) && project.config.itemById.has(uid))
				draft.editFn({
					memberUids: [
						...draft.value.memberUids,
						uid,
					],
				});
		},
		removeMemberFn: (uid) =>
			draft.editFn({
				memberUids: draft.value.memberUids.filter((memberUid) => memberUid !== uid),
			}),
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
