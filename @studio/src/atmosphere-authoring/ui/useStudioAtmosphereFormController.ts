// long-file: 277 lines; one Atmosphere draft visit: its sections and open phase feed the draft's return location, and the draft's failed Save opens the section holding its first issue.
import type { z } from "zod";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import { match, P } from "ts-pattern";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { createCatalogEntryAccessFn } from "~studio/authoring-session/fn/createCatalogEntryAccessFn";
import { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioCatalogEntryIdentity } from "~studio/authoring-session/ui/useStudioCatalogEntryIdentity";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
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
	export type Section = "general" | "timeline";
	export type Props = (
		| {
				/** The saved entry an Edit or Delete visit binds. */
				readonly atmosphereUid: number;
				readonly atmosphere: z.infer<typeof AtmosphereSchema>;
				readonly newUid?: never;
				readonly initialLighting?: never;
		  }
		| {
				/** The UID the `/new` loader reserved and the timeline its draft starts from. */
				readonly newUid: number;
				readonly initialLighting: AtmosphereLightingSchema.Type;
				readonly atmosphereUid?: never;
				readonly atmosphere?: never;
		  }
	) & {
		/** The routed form section; a `/new` draft keeps its section locally. */
		readonly section?: Section;
		/** The timeline phase the Edit route deep-links. */
		readonly phaseUid?: number;
		/** Binds the View's Delete section instead of the form. */
		readonly deleting?: boolean;
	};
	export interface Output extends useStudioCatalogEntryDraft.State {
		readonly atmosphereUid: number;
		readonly section: Section;
		/** The phase the timeline opens when it mounts. */
		readonly phaseUid?: number;
		/** The timeline phase open in Edit; Save and Discard name it for the View to reveal. */
		readonly openPhaseUid?: number;
		readonly selectPhaseFn: (phaseUid: number | undefined) => void;
		readonly openSectionFn: (section: Section, phaseUid?: number) => void;
		readonly title: string;
		readonly titleError?: string;
		readonly setTitleFn: (title: string) => void;
		readonly lighting: AtmosphereLightingSchema.Type;
		readonly lightingError?: string;
		readonly validationIssues: readonly StudioFormValidationIssue[];
		/** The latest failed Save; the timeline opens the phase holding its first issue. */
		readonly submission: useStudioCatalogEntryDraft.Submission;
		readonly setLightingFn: (lighting: AtmosphereLightingSchema.Type) => void;
	}
}

/**
 * Atmosphere fields, sections and exact catalogue/route binding compose the shared routed draft
 * lifetime. A failed Save opens the section holding its first issue.
 */
export const useStudioAtmosphereFormController = (
	props: useStudioAtmosphereFormController.Props,
): useStudioAtmosphereFormController.Output => {
	const { atmosphere, atmosphereUid, deleting = false } = props;
	const project = useStudioProject();
	const { projectId } = project;
	const router = useRouter();
	const { canActFn } = useStudioFormNavigation({
		projectId,
		identity: JSON.stringify([
			"atmosphere-form",
			atmosphereUid,
		]),
	});
	// A `/new` draft has no saved entry to route its sections by.
	const [creation, setCreationFn] = useState<{
		readonly section: useStudioAtmosphereFormController.Section;
		readonly phaseUid?: number;
	}>({
		section: "general",
	});
	const section = props.section ?? creation.section;
	const phaseUid = atmosphereUid === undefined ? creation.phaseUid : props.phaseUid;
	const [openPhaseUid, setOpenPhaseUidFn] = useState<number>();
	const identity = useStudioCatalogEntryIdentity({
		uid: atmosphereUid,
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
					section: deleting ? "delete" : section,
					entryUid: section === "timeline" && !deleting ? openPhaseUid : undefined,
				},
			}),
		}),
		[
			router,
			project.projectId,
			identity.uid,
			deleting,
			section,
			openPhaseUid,
		],
	);
	const showSectionFn = useCallback(
		async (next: useStudioAtmosphereFormController.Section, nextPhaseUid?: number) => {
			if (!canActFn()) return;
			if (atmosphereUid === undefined) {
				setCreationFn({
					section: next,
					phaseUid: nextPhaseUid,
				});
				return;
			}
			await router.navigate({
				to: "/studio/$projectId/atmospheres/$atmosphereUid/form",
				params: {
					projectId,
					atmosphereUid,
				},
				search: {
					section: next,
					phaseUid: nextPhaseUid,
				},
				replace: true,
			});
		},
		[
			canActFn,
			atmosphereUid,
			router,
			projectId,
		],
	);
	const onInvalidSaveFn = useCallback(
		(
			submission: useStudioCatalogEntryDraft.Submission,
			value: z.infer<typeof AtmosphereSchema>,
		) =>
			match(submission.issues[0]?.path)
				.with(
					[
						"lighting",
						"phases",
						P.select(P.number),
						...P.array(),
					],
					(index) => showSectionFn("timeline", value.lighting.phases[index]?.uid),
				)
				.with(
					[
						"title",
						...P.array(),
					],
					() => showSectionFn("general"),
				)
				.otherwise(async () => undefined),
		[
			showSectionFn,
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
		onInvalidSaveFn,
	});
	return {
		atmosphereUid: identity.uid,
		section,
		phaseUid,
		openPhaseUid,
		selectPhaseFn: setOpenPhaseUidFn,
		openSectionFn: (next, nextPhaseUid) => {
			if (draft.pending || draft.missing) return;
			void showSectionFn(next, nextPhaseUid);
		},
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
