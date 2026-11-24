import { useRouter } from "@tanstack/react-router";
import { type RefObject, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { match, P } from "ts-pattern";
import { z } from "zod";

import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { saveStudioResourceMetadataFx } from "~studio/game-config-resource/fx/saveStudioResourceMetadataFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readStudioResourceListTargetFn } from "~studio/resource-authoring/fn/readStudioResourceListTargetFn";
import { editStudioVisualFx } from "~studio/resource-authoring/fx/editStudioVisualFx";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { focusStudioFieldFx } from "~studio/studio-control/fx/focusStudioFieldFx";

type ResourceType = Exclude<ResourceTypeSchema.Type, "material">;

/** Save writes the title, and for Artwork and Image an optional replacement body. */
const ResourceEditSchema = z
	.object({
		uid: IdSchema,
		title: ResourceMetadataSchema.shape.title,
		file: z.instanceof(File).optional(),
	})
	.strict();

type ResourceDraft = z.input<typeof ResourceEditSchema>;

/** The edit visit, its read-only view and the library it returns to. */
const readRoutesFn = (type: ResourceType, projectId: string, resourceUid: IdSchema.Type) => {
	switch (type) {
		case "artwork":
		case "image":
			return {
				edit: {
					paths: [
						type === "artwork"
							? "/studio/$projectId/artwork/$resourceUid/edit"
							: "/studio/$projectId/images/$resourceUid/edit",
					],
					params: {
						projectId,
						resourceUid,
					},
				},
				view: {
					to:
						type === "artwork"
							? "/studio/$projectId/artwork/$resourceUid/detail/overview"
							: "/studio/$projectId/images/$resourceUid/detail/overview",
					params: {
						projectId,
						resourceUid,
					},
					search: true,
				},
			} as const;
		case "music":
		case "sfx":
			return {
				edit: {
					paths: [
						"/studio/$projectId/audio/$audioType/$resourceUid/$sectionId",
					],
					params: {
						projectId,
						audioType: type,
						resourceUid,
						sectionId: "edit",
					},
				},
				view: {
					to: "/studio/$projectId/audio/$audioType/$resourceUid/$sectionId",
					params: {
						projectId,
						audioType: type,
						resourceUid,
						sectionId: "view",
					},
				},
			} as const;
		default:
			return type satisfies never;
	}
};

export namespace useStudioResourceEditController {
	export interface Props {
		readonly resourceUid: IdSchema.Type;
		readonly type: ResourceType;
	}
	export interface Output extends useStudioCatalogEntryDraft.State {
		readonly formRef: RefObject<HTMLElement | null>;
		readonly title: string;
		readonly setTitleFn: (title: string) => void;
		readonly titleError?: string;
		/** A replacement body; only Artwork and Image offer one. */
		readonly file?: File;
		readonly setFileFn: (file: File | undefined) => void;
		/** A deleted resource keeps its dirty or pending draft on screen. */
		readonly retainDraft: boolean;
	}
}

/** One resource title draft, with a replacement file for Artwork and Image, on the shared catalogue draft. */
export const useStudioResourceEditController = ({
	resourceUid,
	type,
}: useStudioResourceEditController.Props): useStudioResourceEditController.Output => {
	const project = useStudioProject();
	const router = useRouter();
	const formRef = useRef<HTMLElement>(null);
	const routes = useMemo(() => {
		const { edit, view } = readRoutesFn(type, project.projectId, resourceUid);
		return {
			edit: edit satisfies useStudioUnsavedChangesRegistration.Route,
			list: router.buildLocation(readStudioResourceListTargetFn(type, project.projectId)),
			view: router.buildLocation(view),
		};
	}, [
		router,
		type,
		project.projectId,
		resourceUid,
	]);
	const readDefinitionFn = useCallback(
		(source: ProjectPayloadSchema.Type): ResourceDraft | undefined => {
			const resource = source.resources.find(
				(candidate) => candidate.uid === resourceUid && candidate.type === type,
			);
			return (
				resource && {
					uid: resource.uid,
					title: resource.title,
				}
			);
		},
		[
			resourceUid,
			type,
		],
	);
	const writeFx = useCallback(
		({
			source,
			expectedRevision,
			value,
		}: {
			readonly source: ProjectPayloadSchema.Type;
			readonly expectedRevision: number;
			readonly value: z.infer<typeof ResourceEditSchema>;
		}) => {
			const request = {
				projectId: source.projectId,
				expectedRevision,
				resourceUid,
				title: value.title,
			};
			return match({
				type,
				file: value.file,
			})
				.with(
					{
						type: P.union("artwork", "image"),
						file: P.nonNullable,
					},
					(replacement) =>
						editStudioVisualFx({
							...request,
							...replacement,
						}),
				)
				.otherwise(() => saveStudioResourceMetadataFx(request));
		},
		[
			resourceUid,
			type,
		],
	);
	const draft = useStudioCatalogEntryDraft({
		commandName: "resource",
		uid: resourceUid,
		isNew: false,
		fallback: {
			uid: resourceUid,
			title: "",
		},
		schema: ResourceEditSchema,
		readDefinitionFn,
		writeFx,
		listLocation: routes.list,
		detailLocation: routes.view,
		route: routes.edit,
		returnToDetail: true,
	});
	const { submission } = draft;
	// Each failed Save owns one commit-time focus request; edits and publications never replay it.
	useLayoutEffect(() => {
		const root = formRef.current;
		if (submission.issues.length === 0 || root === null) return;
		const field = root.querySelector<HTMLInputElement>("input[data-ui-invalid='true']");
		if (field !== null)
			RendererRuntime.runSync(
				focusStudioFieldFx({
					root,
					field,
				}),
			);
	}, [
		submission.attempt,
	]);
	const { editFn } = draft;
	const setFileFn = useCallback(
		(file: File | undefined) =>
			editFn({
				file,
			}),
		[
			editFn,
		],
	);
	return {
		formRef,
		title: draft.value.title,
		setTitleFn: (title) =>
			editFn({
				title,
			}),
		titleError: readStudioFormValidationErrorFn(draft.validationIssues, "title"),
		file: draft.value.file,
		setFileFn,
		retainDraft: draft.dirty || draft.pending,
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
