import { resolvePath, useRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { useCallback, useMemo, useState } from "react";
import { isMatching } from "ts-pattern";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioCatalogEntryDraft } from "~/authoring-session/ui/useStudioCatalogEntryDraft";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { BlockerLocation } from "~/tss/type/BlockerLocation";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";

export namespace useConditionFormController {
	export interface Props {
		readonly conditionUid?: string;
		readonly condition?: ConditionSchema.Type;
	}
	export interface Output extends useStudioCatalogEntryDraft.Output<ConditionSchema.Type> {}
}

/** Binds one catalogue definition to the shared revision-pinned Studio draft lifetime. */
export const useConditionFormController = ({
	conditionUid,
	condition,
}: useConditionFormController.Props): useConditionFormController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const [identity] = useState(() => {
		const uid =
			conditionUid ??
			RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
		return {
			uid,
			isNew: conditionUid === undefined,
			seed:
				condition ??
				({
					uid,
					title: "",
					ruleSets: [
						{
							ruleSetUid: "",
							not: false,
						},
					],
				} satisfies ConditionSchema.Type),
		};
	});
	const readDefinitionFn = useCallback(
		(current: ProjectPayloadSchema.Type) =>
			current.config.conditions.find(({ uid }) => uid === identity.uid),
		[
			identity.uid,
		],
	);
	const replaceConfigFn = useCallback(
		(current: ProjectPayloadSchema.Type, replacement: ConditionSchema.Type | undefined) => {
			const entries = current.config.conditions;
			let next: ConditionSchema.Type[];
			if (replacement === undefined) next = entries.filter(({ uid }) => uid !== identity.uid);
			else if (identity.isNew)
				next = [
					...entries,
					replacement,
				];
			else next = entries.map((entry) => (entry.uid === identity.uid ? replacement : entry));
			return {
				...serializeGameConfigFn(current.config),
				conditions: next,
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
				to: "./conditions",
				params: {
					projectId: project.projectId,
				},
			}),
			detail: router.buildLocation({
				from: studioEntry,
				to: "./conditions/$conditionUid/detail",
				params: {
					projectId: project.projectId,
					conditionUid: identity.uid,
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
					identity.isNew ? "./conditions/new" : "./conditions/$conditionUid/form",
					"preserve",
				) &&
			isMatching(
				identity.isNew
					? {
							projectId: project.projectId,
						}
					: {
							projectId: project.projectId,
							conditionUid: identity.uid,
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
		commandName: "condition",
		uid: identity.uid,
		isNew: identity.isNew,
		fallback: condition ?? identity.seed,
		schema: ConditionSchema,
		readDefinitionFn,
		replaceConfigFn,
		listLocation: locations.list,
		detailLocation: locations.detail,
		ownsRouteFn,
		returnToDetail: true,
	});
	return draft;
};
