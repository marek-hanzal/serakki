import type { z } from "zod";
import { useRouter } from "@tanstack/react-router";
import { useMemo } from "react";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import type { AtmosphereFormSearchSchema } from "~studio/atmosphere-authoring/schema/AtmosphereFormSearchSchema";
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

type SavedEntry = {
	/** The saved entry an Edit or Delete visit binds. */
	readonly atmosphereUid: number;
	readonly atmosphere: z.infer<typeof AtmosphereSchema>;
	readonly newUid?: never;
	readonly initialLighting?: never;
};

type NewEntry = {
	/** The UID the `/new` loader reserved and the timeline its draft starts from. */
	readonly newUid: number;
	readonly initialLighting: AtmosphereLightingSchema.Type;
	readonly atmosphereUid?: never;
	readonly atmosphere?: never;
};

export namespace useStudioAtmosphereDraftController {
	export type Entry = SavedEntry | NewEntry;
	export type Section = NonNullable<z.infer<typeof AtmosphereFormSearchSchema>["section"]>;
	export type Props =
		| (SavedEntry & {
				/** Binds the View's Delete section; such a visit has no form section and never saves. */
				readonly deleting: true;
				readonly section?: never;
				readonly openPhaseUid?: never;
				readonly onInvalidSaveFn?: never;
		  })
		| (Entry & {
				readonly deleting?: false;
				/** The form section Save and Discard return to. */
				readonly section: Section;
				/** The timeline phase open in Edit; Save and Discard name it for the View to reveal. */
				readonly openPhaseUid?: number;
				readonly onInvalidSaveFn: (
					submission: useStudioCatalogEntryDraft.Submission,
					value: z.infer<typeof AtmosphereSchema>,
				) => Promise<void>;
		  });
	export interface Output extends useStudioCatalogEntryDraft.State {
		readonly atmosphereUid: number;
		readonly title: string;
		readonly titleError?: string;
		readonly setTitleFn: (title: string) => void;
		readonly lighting: AtmosphereLightingSchema.Type;
		readonly lightingError?: string;
		readonly validationIssues: readonly StudioFormValidationIssue[];
		/** The latest failed Save; only it may move focus. */
		readonly submission: useStudioCatalogEntryDraft.Submission;
		readonly setLightingFn: (lighting: AtmosphereLightingSchema.Type) => void;
	}
}

/** Atmosphere fields and exact catalogue/route binding compose the shared routed draft lifetime. */
export const useStudioAtmosphereDraftController = (
	props: useStudioAtmosphereDraftController.Props,
): useStudioAtmosphereDraftController.Output => {
	const { atmosphere, deleting = false, section, openPhaseUid } = props;
	const project = useStudioProject();
	const router = useRouter();
	const identity = useStudioCatalogEntryIdentity({
		uid: props.atmosphereUid,
		newUid: props.newUid,
		seedFn: (uid) =>
			props.atmosphere === undefined
				? {
						uid,
						title: "",
						lighting: props.initialLighting,
					}
				: props.atmosphere,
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
					section: section ?? "delete",
					entryUid: section === "timeline" ? openPhaseUid : undefined,
				},
			}),
		}),
		[
			router,
			project.projectId,
			identity.uid,
			section,
			openPhaseUid,
		],
	);
	const definitionRoute = deleting
		? "/studio/$projectId/atmospheres/$atmosphereUid/detail"
		: "/studio/$projectId/atmospheres/$atmosphereUid/form";
	const draft = useStudioCatalogEntryDraft({
		commandName: "atmosphere",
		uid: identity.uid,
		isNew: identity.isNew,
		fallback: atmosphere ?? identity.seed,
		schema: AtmosphereSchema,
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
		returnToDetail: !deleting,
		onInvalidSaveFn: props.onInvalidSaveFn,
	});
	return {
		atmosphereUid: identity.uid,
		title: draft.value.title,
		titleError: readStudioFormValidationErrorFn(draft.validationIssues, "title"),
		setTitleFn: (title) =>
			draft.editFn({
				title,
			}),
		lighting: draft.value.lighting,
		// The timeline opens a failed Save's phase and shows its name, start and transition issues at their fields.
		lightingError: readStudioFormValidationErrorFn(
			draft.validationIssues.filter(
				({ path }) =>
					!(
						path[0] === "lighting" &&
						path[1] === "phases" &&
						(path[3] === "title" || path[3] === "timeOfDayMs" || path[3] === "blend")
					),
			),
			"lighting",
		),
		validationIssues: draft.validationIssues,
		submission: draft.submission,
		setLightingFn: (lighting) =>
			draft.editFn({
				lighting,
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
