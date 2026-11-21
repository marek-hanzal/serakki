import type { z } from "zod";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import type { AtmosphereLightingFrameSchema } from "~/atmosphere/schema/AtmosphereLightingFrameSchema";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { createCatalogEntryAccessFn } from "~studio/authoring-session/fn/createCatalogEntryAccessFn";
import { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioCatalogEntryIdentity } from "~studio/authoring-session/ui/useStudioCatalogEntryIdentity";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";

const atmospheresEntries: createCatalogEntryAccessFn.Entries<z.infer<typeof AtmosphereSchema>> = {
	readFn: (config) => config.atmospheres,
	writeFn: (config, atmospheres) => ({
		...config,
		atmospheres,
	}),
};

export namespace useStudioAtmosphereFormController {
	export interface Props {
		readonly newUid?: number;
		readonly initialLighting?: AtmosphereLightingSchema.Type;
		readonly atmosphereUid?: number;
		readonly atmosphere?: z.infer<typeof AtmosphereSchema>;
		readonly section?: "general" | "timeline" | "delete";
		readonly phaseUid?: number;
	}
	export interface Output extends useStudioCatalogEntryDraft.State {
		readonly atmosphereUid: number;
		readonly title: string;
		readonly titleError?: string;
		readonly setTitleFn: (title: string) => void;
		readonly lighting: AtmosphereLightingSchema.Type;
		readonly lightingError?: string;
		readonly validationIssues: readonly StudioFormValidationIssue[];
		readonly setLightingFn: (lighting: AtmosphereLightingSchema.Type) => void;
	}
}

const omitUndefinedFieldsFn = <Value extends object>(
	value: Value,
	fields: ReadonlyArray<keyof Value>,
) => {
	let normalized = value;
	for (const field of fields) {
		if (!Object.hasOwn(value, field) || value[field] !== undefined) continue;
		if (normalized === value)
			normalized = {
				...value,
			};
		delete normalized[field];
	}
	return normalized;
};

const normalizeAtmosphereFrameFn = (frame: AtmosphereLightingFrameSchema.Type) => {
	const normalized = omitUndefinedFieldsFn(frame, [
		"background",
		"boardOcclusionColor",
		"fog",
		"body",
	]);
	const background = normalized.background;
	if (background === undefined) return normalized;
	const nextBackground = omitUndefinedFieldsFn(background, [
		"color",
		"materialUid",
	]);
	return nextBackground === background
		? normalized
		: {
				...normalized,
				background: nextBackground,
			};
};

const normalizeAtmosphereDraftFn = (
	atmosphere: z.infer<typeof AtmosphereSchema>,
): z.infer<typeof AtmosphereSchema> => ({
	...atmosphere,
	lighting: {
		...omitUndefinedFieldsFn(atmosphere.lighting, [
			"backgroundPeriodMs",
		]),
		phases: atmosphere.lighting.phases.map((phase) => ({
			...phase,
			frame: normalizeAtmosphereFrameFn(phase.frame),
		})),
	},
});

/** Atmosphere fields and exact catalogue/route binding compose the shared routed draft lifetime. */
export const useStudioAtmosphereFormController = ({
	atmosphereUid,
	newUid,
	initialLighting,
	atmosphere,
	section = "general",
	phaseUid,
}: useStudioAtmosphereFormController.Props): useStudioAtmosphereFormController.Output => {
	const project = useStudioProject();
	const router = useRouter();
	const identity = useStudioCatalogEntryIdentity({
		uid: atmosphereUid,
		newUid,
		seedFn: (uid) =>
			atmosphere ?? {
				uid,
				title: "",
				lighting: initialLighting ?? {
					shadowCapacity: 1,
					phases: [],
				},
			},
	});
	const access = useMemo(
		() => createCatalogEntryAccessFn(identity, atmospheresEntries),
		[
			identity,
		],
	);
	const locations = useMemo(
		() => ({
			list: router.buildLocation({
				to: "/studio/$projectId/atmospheres",
				params: {
					projectId: project.projectId,
				},
			}),
			detail: router.buildLocation({
				to: "/studio/$projectId/atmospheres/$atmosphereUid/detail",
				params: {
					projectId: project.projectId,
					atmosphereUid: identity.uid,
				},
				search: {
					section,
					phaseUid: section === "timeline" ? phaseUid : undefined,
				},
			}),
		}),
		[
			router,
			project.projectId,
			identity.uid,
			section,
			phaseUid,
		],
	);
	const definitionRoute =
		section === "delete"
			? "/studio/$projectId/atmospheres/$atmosphereUid/detail"
			: "/studio/$projectId/atmospheres/$atmosphereUid/form";
	const draft = useStudioCatalogEntryDraft({
		commandName: "atmosphere",
		uid: identity.uid,
		isNew: identity.isNew,
		fallback: atmosphere ?? identity.seed,
		schema: AtmosphereSchema,
		normalizeDraftFn: normalizeAtmosphereDraftFn,
		readDefinitionFn: access.readDefinitionFn,
		replaceConfigFn: access.replaceConfigFn,
		listLocation: locations.list,
		detailLocation: locations.detail,
		route: {
			paths: [
				identity.isNew ? "/studio/$projectId/atmospheres/new" : definitionRoute,
			],
			params: identity.isNew
				? {
						projectId: project.projectId,
					}
				: {
						projectId: project.projectId,
						atmosphereUid: identity.uid,
					},
		},
		returnToDetail: section !== "delete",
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
	const setLightingFn = useCallback(
		(lighting: AtmosphereLightingSchema.Type) =>
			draft.editFn({
				lighting,
			}),
		[
			draft.editFn,
		],
	);
	return {
		atmosphereUid: identity.uid,
		title: draft.value.title,
		titleError: readStudioFormValidationErrorFn(draft.validationIssues, "title"),
		setTitleFn,
		lighting: draft.value.lighting,
		lightingError: readStudioFormValidationErrorFn(
			draft.validationIssues.filter(
				({ path }) =>
					!(path[0] === "lighting" && path[1] === "phases" && path[3] === "title"),
			),
			"lighting",
		),
		validationIssues: draft.validationIssues,
		setLightingFn,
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
