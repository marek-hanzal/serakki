import { resolvePath, useRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { useCallback, useMemo, useState } from "react";
import { isMatching } from "ts-pattern";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { useStudioCatalogEntryDraft } from "~/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { BlockerLocation } from "~/tss/type/BlockerLocation";

export namespace useStudioMaterialFormController {
	export interface Props {
		readonly materialUid?: string;
		readonly material?: MaterialSchema.Type;
	}
	export interface Output extends useStudioCatalogEntryDraft.State {
		readonly material: MaterialSchema.Type;
		readonly editFn: (change: Partial<Omit<MaterialSchema.Type, "uid">>) => void;
		readonly titleError?: string;
		readonly validationError?: string;
	}
}

const omitUndefinedMapArtworkFn = <
	Map extends {
		readonly artworkUid?: string | undefined;
	},
>(
	map: Map,
) => {
	if (map.artworkUid !== undefined || !Object.hasOwn(map, "artworkUid")) return map;
	const { artworkUid: _artworkUid, ...settings } = map;
	return settings;
};

const normalizeMaterialDraftFn = (material: MaterialSchema.Type): MaterialSchema.Type => {
	const draft = {
		...material,
	};
	if (draft.normal === undefined) delete draft.normal;
	if (draft.translucency === undefined) delete draft.translucency;
	else if (draft.translucency.selfLight === undefined) {
		const { selfLight: _selfLight, ...translucency } = draft.translucency;
		draft.translucency = translucency;
	}
	if (draft.glow === undefined) delete draft.glow;
	for (const key of [
		"roughness",
		"metallic",
		"specular",
	] as const) {
		const map = draft[key];
		if (map === undefined) delete draft[key];
		else draft[key] = omitUndefinedMapArtworkFn(map);
	}
	if (draft.emissive === undefined) delete draft.emissive;
	else draft.emissive = omitUndefinedMapArtworkFn(draft.emissive);
	return draft;
};

/** Material identity, map fields and exact catalogue/route binding; draft settlement stays shared. */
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
			},
		};
	});
	const readDefinitionFn = useCallback(
		(current: ProjectPayloadSchema.Type) =>
			current.config.materials.find(({ uid }) => uid === identity.uid),
		[
			identity.uid,
		],
	);
	const replaceConfigFn = useCallback(
		(current: ProjectPayloadSchema.Type, replacement: MaterialSchema.Type | undefined) => {
			const materials = current.config.materials;
			let next: MaterialSchema.Type[];
			if (replacement === undefined)
				next = materials.filter(({ uid }) => uid !== identity.uid);
			else if (identity.isNew)
				next = [
					...materials,
					replacement,
				];
			else
				next = materials.map((entry) => (entry.uid === identity.uid ? replacement : entry));
			return {
				...serializeGameConfigFn(current.config),
				materials: next,
			};
		},
		[
			identity.uid,
			identity.isNew,
		],
	);
	const locations = useMemo(
		() => ({
			list: router.buildLocation({
				from: studioEntry,
				to: "./materials",
				params: {
					projectId: project.projectId,
				},
			}),
			detail: router.buildLocation({
				from: studioEntry,
				to: "./materials/$materialUid/detail",
				params: {
					projectId: project.projectId,
					materialUid: identity.uid,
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
	const ownsRouteFn = useCallback(
		(location: BlockerLocation) =>
			location.routeId ===
				resolvePath(
					studioEntry,
					identity.isNew ? "./materials/new" : "./materials/$materialUid/detail",
					"preserve",
				) &&
			isMatching(
				identity.isNew
					? {
							projectId: project.projectId,
						}
					: {
							projectId: project.projectId,
							materialUid: identity.uid,
						},
				location.params,
			),
		[
			studioEntry,
			identity.isNew,
			project.projectId,
			identity.uid,
		],
	);
	const draft = useStudioCatalogEntryDraft({
		commandName: "material",
		uid: identity.uid,
		isNew: identity.isNew,
		fallback: material ?? identity.seed,
		schema: MaterialSchema,
		normalizeDraftFn: normalizeMaterialDraftFn,
		readDefinitionFn,
		replaceConfigFn,
		listLocation: locations.list,
		detailLocation: locations.detail,
		ownsRouteFn,
	});
	return {
		material: draft.value,
		editFn: draft.editFn,
		titleError: readStudioFormValidationErrorFn(draft.validationIssues, "title"),
		validationError: draft.validationIssues.find((issue) => issue.path[0] !== "title")?.message,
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
