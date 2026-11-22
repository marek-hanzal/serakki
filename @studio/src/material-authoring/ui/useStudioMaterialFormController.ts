import { useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { createCatalogEntryAccessFn } from "~studio/authoring-session/fn/createCatalogEntryAccessFn";
import type { MaterialSectionOptions } from "~studio/material-authoring/constant/MaterialSectionOptions";
import { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioCatalogEntryIdentity } from "~studio/authoring-session/ui/useStudioCatalogEntryIdentity";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";

const materialsEntries: createCatalogEntryAccessFn.Entries<MaterialSchema.Type> = {
	readFn: (config) => config.materials,
	writeFn: (config, materials) => ({
		...config,
		materials,
	}),
};

export namespace useStudioMaterialFormController {
	export interface Props {
		readonly newUid?: number;
		readonly materialUid?: number;
		readonly material?: MaterialSchema.Type;
		/** The View section that Save and Discard return to; `delete` binds the View's Delete section. */
		readonly section?: (typeof MaterialSectionOptions)[number]["value"];
	}
	export interface Output extends useStudioCatalogEntryDraft.State {
		readonly material: MaterialSchema.Type;
		readonly editFn: (change: Partial<Omit<MaterialSchema.Type, "uid">>) => void;
		readonly titleError?: string;
		readonly validationError?: string;
	}
}

/** Material identity, map fields and exact catalogue/route binding; draft settlement stays shared. */
export const useStudioMaterialFormController = ({
	materialUid,
	newUid,
	material,
	section = "artwork",
}: useStudioMaterialFormController.Props): useStudioMaterialFormController.Output => {
	const project = useStudioProject();
	const router = useRouter();
	const identity = useStudioCatalogEntryIdentity({
		uid: materialUid,
		newUid,
		seedFn: (uid) =>
			material ?? {
				uid,
				title: "",
				artworkUid: 0,
			},
	});
	const access = useMemo(
		() => createCatalogEntryAccessFn(identity, materialsEntries),
		[
			identity,
		],
	);
	const locations = useMemo(
		() => ({
			list: router.buildLocation({
				to: "/studio/$projectId/materials",
				params: {
					projectId: project.projectId,
				},
			}),
			detail: router.buildLocation({
				to: "/studio/$projectId/materials/$materialUid/detail",
				params: {
					projectId: project.projectId,
					materialUid: identity.uid,
				},
				search: {
					section,
				},
			}),
		}),
		[
			router,
			project.projectId,
			identity.uid,
			section,
		],
	);
	const definitionRoute =
		section === "delete"
			? "/studio/$projectId/materials/$materialUid/detail"
			: "/studio/$projectId/materials/$materialUid/form";
	const draft = useStudioCatalogEntryDraft({
		commandName: "material",
		uid: identity.uid,
		isNew: identity.isNew,
		fallback: material ?? identity.seed,
		schema: MaterialSchema,
		readDefinitionFn: access.readDefinitionFn,
		replaceConfigFn: access.replaceConfigFn,
		listLocation: locations.list,
		detailLocation: locations.detail,
		route: {
			paths: [
				identity.isNew ? "/studio/$projectId/materials/new" : definitionRoute,
			],
			params: identity.isNew
				? {
						projectId: project.projectId,
					}
				: {
						projectId: project.projectId,
						materialUid: identity.uid,
					},
		},
		returnToDetail: section !== "delete",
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
