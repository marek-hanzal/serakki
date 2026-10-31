import { resolvePath, useRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { useCallback, useMemo, useState } from "react";
import { isMatching } from "ts-pattern";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { useStudioCatalogEntryDraft } from "~/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { BlockerLocation } from "~/tss/type/BlockerLocation";

export namespace useStudioAtmosphereFormController {
	export interface Props {
		readonly atmosphereUid?: string;
		readonly atmosphere?: AtmosphereSchema.Type;
	}
	export interface Output extends useStudioCatalogEntryDraft.State {
		readonly atmosphereUid: string;
		readonly title: string;
		readonly titleError?: string;
		readonly setTitleFn: (title: string) => void;
		readonly lighting: AtmosphereLightingSchema.Type;
		readonly lightingError?: string;
		readonly setLightingFn: (lighting: AtmosphereLightingSchema.Type) => void;
	}
}

/** Atmosphere fields and exact catalogue/route binding compose the shared routed draft lifetime. */
export const useStudioAtmosphereFormController = ({
	atmosphereUid,
	atmosphere,
}: useStudioAtmosphereFormController.Props): useStudioAtmosphereFormController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const [identity] = useState(() => {
		const uid =
			atmosphereUid ??
			RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
		return {
			uid,
			isNew: atmosphereUid === undefined,
			seed: atmosphere ?? {
				uid,
				title: "",
				lighting: structuredClone(DefaultAtmosphereLighting),
			},
		};
	});
	const readDefinitionFn = useCallback(
		(current: ProjectPayloadSchema.Type) =>
			current.config.atmospheres.find(({ uid }) => uid === identity.uid),
		[
			identity.uid,
		],
	);
	const replaceConfigFn = useCallback(
		(current: ProjectPayloadSchema.Type, replacement: AtmosphereSchema.Type | undefined) => {
			const atmospheres = current.config.atmospheres;
			let next: AtmosphereSchema.Type[];
			if (replacement === undefined)
				next = atmospheres.filter(({ uid }) => uid !== identity.uid);
			else if (identity.isNew)
				next = [
					...atmospheres,
					replacement,
				];
			else
				next = atmospheres.map((entry) =>
					entry.uid === identity.uid ? replacement : entry,
				);
			return {
				...serializeGameConfigFn(current.config),
				atmospheres: next,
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
				to: "./atmospheres",
				params: {
					projectId: project.projectId,
				},
			}),
			detail: router.buildLocation({
				from: studioEntry,
				to: "./atmospheres/$atmosphereUid/detail",
				params: {
					projectId: project.projectId,
					atmosphereUid: identity.uid,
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
					identity.isNew ? "./atmospheres/new" : "./atmospheres/$atmosphereUid/detail",
					"preserve",
				) &&
			isMatching(
				identity.isNew
					? {
							projectId: project.projectId,
						}
					: {
							projectId: project.projectId,
							atmosphereUid: identity.uid,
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
		commandName: "atmosphere",
		uid: identity.uid,
		isNew: identity.isNew,
		fallback: atmosphere ?? identity.seed,
		schema: AtmosphereSchema,
		readDefinitionFn,
		replaceConfigFn,
		listLocation: locations.list,
		detailLocation: locations.detail,
		ownsRouteFn,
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
		lightingError: readStudioFormValidationErrorFn(draft.validationIssues, "lighting"),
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
