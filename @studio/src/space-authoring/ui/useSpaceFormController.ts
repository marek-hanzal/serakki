import { useRouter } from "@tanstack/react-router";
import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { z } from "zod";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { SpaceSchema } from "~/space/schema/SpaceSchema";
import { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioCatalogEntryIdentity } from "~studio/authoring-session/ui/useStudioCatalogEntryIdentity";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { readOutcomeSchemaIssuesFn } from "~studio/production-authoring/fn/readOutcomeSchemaIssuesFn";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readSpaceAuthoringIssuesFn } from "~studio/space-authoring/fn/readSpaceAuthoringIssuesFn";
import { readSpaceSaveBoardFn } from "~studio/space-authoring/fn/readSpaceSaveBoardFn";
import { resizeSpaceMaskFn } from "~studio/space-authoring/fn/resizeSpaceMaskFn";
import type { SpaceSection } from "~studio/space-authoring/type/SpaceSection";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";

type Space = z.infer<typeof SpaceSchema>;

export namespace useSpaceFormController {
	export interface Props {
		readonly newUid?: number;
		readonly space?: Space;
		readonly section: SpaceSection;
	}
	export interface Output extends useStudioCatalogEntryDraft.State {
		readonly project: ProjectPayloadSchema.Type;
		readonly value: Space;
		readonly dimensions?: SizeSchema.Type;
		readonly setValueFn: Dispatch<SetStateAction<Space>>;
		readonly touchFieldFn: (field: string) => void;
		readonly retainDraft: boolean;
		readonly issues: ReadonlyArray<StudioFormValidationIssue>;
	}
}

const readSpaceSaveValueFn = (value: Space): Space => ({
	uid: value.uid,
	title: value.title,
	// The form edits text; a blank description is absent, never an empty authored value.
	...(value.description === undefined || value.description.trim().length === 0
		? {}
		: {
				description: value.description,
			}),
	atmosphereUid: value.atmosphereUid,
	width: value.width,
	height: value.height,
	mask: value.mask,
	board: readSpaceSaveBoardFn(value),
});

/** Save stores the draft without its guides and prepared topology. */
const SpaceSaveSchema = z.preprocess((value: Space) => readSpaceSaveValueFn(value), SpaceSchema);

/** One Space draft on the shared catalogue lifetime; references are rechecked against the fresh config. */
export const useSpaceFormController = ({
	space,
	newUid,
	section,
}: useSpaceFormController.Props): useSpaceFormController.Output => {
	const project = useStudioProject();
	const router = useRouter();
	const identity = useStudioCatalogEntryIdentity({
		uid: space?.uid,
		newUid,
		seedFn: (uid): Space =>
			space ?? {
				uid,
				title: "",
				atmosphereUid: project.config.atmospheres[0]?.uid ?? 0,
				...project.config.meta.defaultSpaceSize,
				board: [],
				mask: [],
			},
	});
	const readDefinitionFn = useCallback(
		(current: ProjectPayloadSchema.Type) =>
			current.config.spaces.find((entry) => entry.uid === identity.uid),
		[
			identity.uid,
		],
	);
	const replaceConfigFn = useCallback(
		(current: ProjectPayloadSchema.Type, replacement: Space | undefined) => {
			const config = serializeGameConfigFn(current.config);
			if (replacement === undefined)
				return {
					...config,
					spaces: config.spaces.filter((entry) => entry.uid !== identity.uid),
				};
			const issue = readSpaceAuthoringIssuesFn(replacement, current.config)[0];
			if (issue !== undefined)
				throw new ProjectOperationError({
					reason: "invalid-config",
					message: issue.message,
				});
			return {
				...config,
				spaces: identity.isNew
					? [
							...config.spaces,
							replacement,
						]
					: config.spaces.map((entry) =>
							entry.uid === identity.uid ? replacement : entry,
						),
			};
		},
		[
			identity,
		],
	);
	const locations = useMemo(
		() => ({
			list: router.buildLocation({
				to: "/studio/$projectId/spaces",
				params: {
					projectId: project.projectId,
				},
			}),
			detail: router.buildLocation({
				to: "/studio/$projectId/spaces/$spaceUid/detail/$sectionId",
				params: {
					projectId: project.projectId,
					spaceUid: identity.uid,
					sectionId: section,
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
	const draft = useStudioCatalogEntryDraft({
		commandName: "space",
		uid: identity.uid,
		isNew: identity.isNew,
		fallback: space ?? identity.seed,
		schema: SpaceSaveSchema,
		readDefinitionFn,
		replaceConfigFn,
		listLocation: locations.list,
		detailLocation: locations.detail,
		route: identity.isNew
			? {
					paths: [
						"/studio/$projectId/spaces/new",
						"/studio/$projectId/spaces/new/$sectionId",
					],
					params: {
						projectId: project.projectId,
					},
				}
			: {
					paths: [
						"/studio/$projectId/spaces/$spaceUid/form",
						"/studio/$projectId/spaces/$spaceUid/form/$sectionId",
					],
					params: {
						projectId: project.projectId,
						spaceUid: identity.uid,
					},
				},
		returnToDetail: true,
	});
	// Discard asks through the leave prompt, like the Item and Project editors, so Board work is not lost to one key.
	const leave = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `space-leave:${identity.uid}:${section}`,
	});
	const [attemptedSave, setAttemptedSaveFn] = useState(false);
	const [touchedFields, setTouchedFieldsFn] = useState<ReadonlySet<string>>(() => new Set());
	const { updateFn } = draft;
	const setValueFn = useCallback<Dispatch<SetStateAction<Space>>>(
		(next) =>
			updateFn((previous) => {
				const changed = typeof next === "function" ? next(previous) : next;
				return changed.width === previous.width && changed.height === previous.height
					? changed
					: {
							...changed,
							mask: resizeSpaceMaskFn(changed),
						};
			}),
		[
			updateFn,
		],
	);
	const candidate = readSpaceSaveValueFn(draft.value);
	const validation = SpaceSchema.safeParse(candidate);
	const issues = validation.success
		? readSpaceAuthoringIssuesFn(validation.data, project.config)
		: readOutcomeSchemaIssuesFn(validation.error.issues, candidate);
	// Board editing remains available while unrelated draft fields are invalid.
	const dimensions = SizeSchema.safeParse({
		width: draft.value.width,
		height: draft.value.height,
	});
	const touchFieldFn = useCallback(
		(field: string) => {
			if (!leave.canActFn()) return;
			setTouchedFieldsFn((current) => new Set(current).add(field));
		},
		[
			leave.canActFn,
		],
	);
	const { saveFn: saveDraftFn } = draft;
	const saveFn = useCallback(async () => {
		setAttemptedSaveFn(true);
		return saveDraftFn();
	}, [
		saveDraftFn,
	]);
	return {
		...draft,
		project,
		dimensions: dimensions.success ? dimensions.data : undefined,
		setValueFn,
		touchFieldFn,
		retainDraft: draft.dirty || draft.pending,
		canSave: draft.canSave && issues.length === 0,
		saveFn,
		discardFn: () =>
			void leave.discardFn(draft.isNew || draft.missing ? locations.list : locations.detail),
		issues: issues.filter((issue) => attemptedSave || touchedFields.has(String(issue.path[0]))),
	};
};
