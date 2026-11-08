import { resolvePath, useRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { useCallback, useMemo, useState } from "react";
import { isMatching } from "ts-pattern";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioCatalogEntryDraft } from "~/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { CounterSchema } from "~/counter/schema/CounterSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { BlockerLocation } from "~/tss/type/BlockerLocation";

export namespace useStudioCounterFormController {
	export interface Props {
		readonly counterUid?: string;
		readonly counter?: CounterSchema.Type;
		readonly deleting?: boolean;
	}
	export interface Output extends useStudioCatalogEntryDraft.State {
		readonly counterUid: string;
		readonly title: string;
		readonly titleError?: string;
		readonly setTitleFn: (title: string) => void;
	}
}

/** One Counter draft replaces only its identity in the latest confirmed catalogue. */
export const useStudioCounterFormController = ({
	counterUid,
	counter,
	deleting = false,
}: useStudioCounterFormController.Props): useStudioCounterFormController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const [identity] = useState(() => {
		const uid =
			counterUid ??
			RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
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
		(current: ProjectPayloadSchema.Type, replacement: CounterSchema.Type | undefined) => {
			const counters = current.config.counters;
			let next: CounterSchema.Type[];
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
			location.routeId ===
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
