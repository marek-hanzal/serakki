import type { z } from "zod";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { useCallback, useMemo, useState } from "react";
import { isMatching } from "ts-pattern";
import { CounterSchema } from "~/counter/schema/CounterSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { useStudioCatalogEntryDraft } from "~studio/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { BlockerLocation } from "~studio/tss/type/BlockerLocation";

export namespace useStudioCounterFormController {
	export interface Props {
		readonly newUid?: number;
		readonly counterUid?: number;
		readonly counter?: z.infer<typeof CounterSchema>;
		readonly deleting?: boolean;
	}
	export interface Output extends useStudioCatalogEntryDraft.State {
		readonly counterUid: number;
		readonly title: string;
		readonly titleError?: string;
		readonly setTitleFn: (title: string) => void;
	}
}

/** One Counter draft replaces only its identity in the latest confirmed catalogue. */
export const useStudioCounterFormController = ({
	counterUid,
	newUid,
	counter,
	deleting = false,
}: useStudioCounterFormController.Props): useStudioCounterFormController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const [identity] = useState(() => {
		const uid = counterUid ?? newUid;
		if (uid === undefined) throw new Error("New authoring routes require a reserved UID.");
		return {
			uid,
			isNew: counterUid === undefined,
			seed: counter ?? {
				uid,
				title: "",
			},
		};
	});
	const readDefinitionFn = useCallback(
		(current: ProjectPayloadSchema.Type) =>
			current.config.counters.find(({ uid }) => uid === identity.uid),
		[
			identity.uid,
		],
	);
	const replaceConfigFn = useCallback(
		(
			current: ProjectPayloadSchema.Type,
			replacement: z.infer<typeof CounterSchema> | undefined,
		) => {
			const counters = current.config.counters;
			let next: z.infer<typeof CounterSchema>[];
			if (replacement === undefined)
				next = counters.filter(({ uid }) => uid !== identity.uid);
			else if (identity.isNew)
				next = [
					...counters,
					replacement,
				];
			else next = counters.map((entry) => (entry.uid === identity.uid ? replacement : entry));
			return {
				...serializeGameConfigFn(current.config),
				counters: next,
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
				to: "./counters",
				params: {
					projectId: project.projectId,
				},
			}),
			detail: router.buildLocation({
				from: studioEntry,
				to: "./counters/$counterUid/detail",
				params: {
					projectId: project.projectId,
					counterUid: identity.uid,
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
	const definitionRoute = deleting
		? "./counters/$counterUid/delete"
		: "./counters/$counterUid/form";
	const ownsRouteFn = useCallback(
		(location: BlockerLocation) =>
			location.fullPath ===
				resolvePath(
					studioEntry,
					identity.isNew ? "./counters/new" : definitionRoute,
					"preserve",
				) &&
			isMatching(
				identity.isNew
					? {
							projectId: project.projectId,
						}
					: {
							projectId: project.projectId,
							counterUid: identity.uid,
						},
				location.params,
			),
		[
			studioEntry,
			identity.isNew,
			identity.uid,
			project.projectId,
			definitionRoute,
		],
	);
	const draft = useStudioCatalogEntryDraft({
		commandName: "counter",
		uid: identity.uid,
		isNew: identity.isNew,
		fallback: counter ?? identity.seed,
		schema: CounterSchema,
		readDefinitionFn,
		replaceConfigFn,
		listLocation: locations.list,
		detailLocation: locations.detail,
		ownsRouteFn,
		returnToDetail: !deleting,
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
	return {
		counterUid: identity.uid,
		title: draft.value.title,
		titleError: readStudioFormValidationErrorFn(draft.validationIssues, "title"),
		setTitleFn,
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
