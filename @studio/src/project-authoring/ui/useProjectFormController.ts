import { useRouter } from "@tanstack/react-router";
import { type RefObject, useCallback, useMemo, useRef } from "react";
import { P } from "ts-pattern";
import { z } from "zod";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { applyProjectFormDraftFn } from "~studio/project-authoring/fn/applyProjectFormDraftFn";
import { readProjectFormValuesFn } from "~studio/project-authoring/fn/readProjectFormValuesFn";
import { readProjectSectionForPathFn } from "~studio/project-authoring/fn/readProjectSectionForPathFn";
import { ProjectFormSchema } from "~studio/project-authoring/schema/ProjectFormSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectSectionId } from "~studio/project-authoring/type/ProjectSectionId";
import { revealStudioInvalidFieldFx } from "~studio/studio-control/fx/revealStudioInvalidFieldFx";

export namespace useProjectFormController {
	/** The Project is the only entry of its own catalogue; UID 0 names it inside the shared draft. */
	export type Draft = ProjectFormSchema.Type & {
		readonly uid: 0;
	};
	export interface Props {
		readonly sectionId: ProjectSectionId;
	}
	export interface Output extends useStudioCatalogEntryDraft.Output<Draft> {
		readonly rootRef: RefObject<HTMLElement | null>;
		readonly project: ProjectPayloadSchema.Type;
	}
}

type ProjectDraft = useProjectFormController.Draft;

const readDraftFn = (project: Pick<ProjectPayloadSchema.Type, "config">): ProjectDraft => ({
	...readProjectFormValuesFn(project),
	uid: 0,
});

/** Save stores the authored Project values without the draft's catalogue identity. */
const ProjectSaveSchema = ProjectFormSchema.extend({
	uid: z.literal(0),
}).transform(({ uid: _uid, ...value }) => value);

/**
 * One Project draft on the shared catalogue lifetime. Save applies only the fields changed since
 * the draft started to fresh config; an ID change lands on the new route through the route's
 * rename redirect.
 */
export const useProjectFormController = ({
	sectionId,
}: useProjectFormController.Props): useProjectFormController.Output => {
	const project = useStudioProject();
	const router = useRouter();
	const shell = useStudioShellNavigation();
	const rootRef = useRef<HTMLElement>(null);
	const canonical = useMemo(
		() => readDraftFn(project),
		[
			project,
		],
	);
	// The values this draft started from; applying only their delta keeps concurrent edits.
	const baselineRef = useRef(canonical);
	const readDefinitionFn = useCallback(
		(current: ProjectPayloadSchema.Type) =>
			current === project ? canonical : readDraftFn(current),
		[
			project,
			canonical,
		],
	);
	const replaceConfigFn = useCallback(
		(current: ProjectPayloadSchema.Type, replacement: ProjectFormSchema.Type | undefined) => {
			if (replacement === undefined)
				throw new Error("A Project draft cannot delete its Project.");
			const { uid: _uid, ...baseline } = baselineRef.current;
			return applyProjectFormDraftFn(current, replacement, baseline);
		},
		[],
	);
	const locations = useMemo(
		() => ({
			detail: router.buildLocation({
				to: "/studio/$projectId/project/detail/$sectionId",
				params: {
					projectId: project.projectId,
					sectionId,
				},
			}),
			invalidFn: (nextSectionId: ProjectSectionId) =>
				router.buildLocation({
					to: "/studio/$projectId/project/form/$sectionId",
					params: {
						projectId: project.projectId,
						sectionId: nextSectionId,
					},
				}),
		}),
		[
			router,
			project.projectId,
			sectionId,
		],
	);
	// Discard asks through the leave prompt; a failed Save opens the section owning its first issue.
	const navigation = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `project-leave:${sectionId}`,
	});
	// Reveal belongs to the failed Save that requested it while its issues still stand unedited.
	const submissionRef = useRef<useStudioCatalogEntryDraft.Submission>(undefined);
	const { navigateFn } = navigation;
	const onInvalidSaveFn = useCallback(
		async (submission: useStudioCatalogEntryDraft.Submission) => {
			const issue = submission.issues[0];
			if (issue === undefined) return;
			const invalidSectionId = readProjectSectionForPathFn(issue.path);
			await navigateFn(locations.invalidFn(invalidSectionId));
			RendererRuntime.runFork(
				revealStudioInvalidFieldFx({
					readRootFn: () => rootRef.current,
					isCurrentFn: (root) =>
						submissionRef.current?.issues === submission.issues &&
						shell.canNavigateFn() &&
						root.dataset.uiProjectSection === invalidSectionId,
				}),
			);
		},
		[
			navigateFn,
			locations,
			shell.canNavigateFn,
		],
	);
	const draft = useStudioCatalogEntryDraft<ProjectDraft, ProjectFormSchema.Type>({
		commandName: "project",
		uid: 0,
		isNew: false,
		fallback: canonical,
		schema: ProjectSaveSchema,
		readDefinitionFn,
		replaceConfigFn,
		listLocation: locations.detail,
		detailLocation: locations.detail,
		route: {
			paths: [
				"/studio/$projectId/project/form",
				"/studio/$projectId/project/form/",
				"/studio/$projectId/project/form/$sectionId",
			],
			params: {
				projectId: project.projectId,
				sectionId: P.optional(P.not("translations")),
			},
		},
		returnToDetail: true,
		onInvalidSaveFn,
	});
	if (!draft.dirty && !draft.pending) baselineRef.current = canonical;
	submissionRef.current = draft.submission;
	return {
		...draft,
		rootRef,
		project,
		discardFn: () => void navigation.discardFn(locations.detail),
	};
};
