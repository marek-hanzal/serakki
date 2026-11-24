import type { z } from "zod";
import { useRouter } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { match, P } from "ts-pattern";
import type { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { useStudioAtmosphereDraftController } from "~studio/atmosphere-authoring/ui/useStudioAtmosphereDraftController";
import type { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";

export namespace useStudioAtmosphereFormController {
	export type Props = useStudioAtmosphereDraftController.Entry & {
		/** The routed form section; a `/new` draft keeps its section locally. */
		readonly section?: useStudioAtmosphereDraftController.Section;
		/** The timeline phase the Edit route deep-links. */
		readonly phaseUid?: number;
	};
	/** The phase holding a failed Save's first issue, for the timeline to open once. */
	export interface PhaseReveal {
		readonly phaseUid: number;
		/** The issue lies in the phase's blend, so its Transition pane opens too. */
		readonly transition: boolean;
		readonly attempt: number;
	}
	export interface Output extends useStudioAtmosphereDraftController.Output {
		readonly section: useStudioAtmosphereDraftController.Section;
		/** The phase the timeline opens when it mounts. */
		readonly phaseUid?: number;
		/** The timeline phase open in Edit; Save and Discard name it for the View to reveal. */
		readonly openPhaseUid?: number;
		readonly selectPhaseFn: (phaseUid: number | undefined) => void;
		readonly openSectionFn: (
			section: useStudioAtmosphereDraftController.Section,
			phaseUid?: number,
		) => void;
		/**
		 * Present while the timeline shows the phase the latest failed Save named, until an edit,
		 * a section change or another phase retires it.
		 */
		readonly reveal?: PhaseReveal;
	}
}

/**
 * Owns the Edit form's sections and open phase over the Atmosphere draft. A failed Save opens the
 * section holding its first issue, and for a phase issue that phase.
 */
export const useStudioAtmosphereFormController = (
	props: useStudioAtmosphereFormController.Props,
): useStudioAtmosphereFormController.Output => {
	const { atmosphereUid } = props;
	const { projectId } = useStudioProject();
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
		readonly section: useStudioAtmosphereDraftController.Section;
		readonly phaseUid?: number;
	}>({
		section: "general",
	});
	const section = props.section ?? creation.section;
	const phaseUid = atmosphereUid === undefined ? creation.phaseUid : props.phaseUid;
	const [openPhaseUid, setOpenPhaseUidFn] = useState<number>();
	// Remounted timelines would replay a reveal they each consumed, so this owner retires it.
	const [reveal, setRevealFn] = useState<useStudioAtmosphereFormController.PhaseReveal>();
	const showSectionFn = useCallback(
		async (next: useStudioAtmosphereDraftController.Section, nextPhaseUid?: number) => {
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
						P.number,
						...P.array(),
					],
					(path) => {
						const revealed = value.lighting.phases[path[2]]?.uid;
						if (revealed !== undefined)
							setRevealFn({
								phaseUid: revealed,
								transition: path[3] === "blend",
								attempt: submission.attempt,
							});
						return showSectionFn("timeline", revealed);
					},
				)
				.with(
					[
						"title",
						...P.array(),
					],
					[
						"lighting",
						P.union("shadowCapacity", "backgroundPeriodMs"),
						...P.array(),
					],
					() => showSectionFn("general"),
				)
				.otherwise(async () => undefined),
		[
			showSectionFn,
		],
	);
	const draft = useStudioAtmosphereDraftController({
		...props,
		section,
		openPhaseUid,
		onInvalidSaveFn,
	});
	const { submission } = draft;
	return {
		...draft,
		section,
		phaseUid,
		openPhaseUid,
		selectPhaseFn: (selected) => {
			setOpenPhaseUidFn(selected);
			setRevealFn((current) => (current?.phaseUid === selected ? current : undefined));
		},
		openSectionFn: (next, nextPhaseUid) => {
			if (draft.pending || draft.missing) return;
			setRevealFn(undefined);
			void showSectionFn(next, nextPhaseUid);
		},
		reveal:
			reveal !== undefined &&
			section === "timeline" &&
			reveal.phaseUid === phaseUid &&
			reveal.attempt === submission.attempt &&
			submission.issues.length > 0
				? reveal
				: undefined,
	};
};
