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
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";

export namespace useRuleSetFormController {
	export interface Props {
		readonly ruleSetUid?: string;
		readonly ruleSet?: RuleSetSchema.Type;
	}
	export interface Output extends useStudioCatalogEntryDraft.Output<RuleSetSchema.Type> {}
}

/** Binds one catalogue definition to the shared revision-pinned Studio draft lifetime. */
export const useRuleSetFormController = ({
	ruleSetUid,
	ruleSet,
}: useRuleSetFormController.Props): useRuleSetFormController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const [identity] = useState(() => {
		const uid =
			ruleSetUid ??
			RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
		return {
			uid,
			isNew: ruleSetUid === undefined,
			seed:
				ruleSet ??
				({
					uid,
					title: "",
					rules: [],
				} satisfies RuleSetSchema.Type),
		};
	});
	const readDefinitionFn = useCallback(
		(current: ProjectPayloadSchema.Type) =>
			current.config.ruleSets.find(({ uid }) => uid === identity.uid),
		[
			identity.uid,
		],
	);
	const replaceConfigFn = useCallback(
		(current: ProjectPayloadSchema.Type, replacement: RuleSetSchema.Type | undefined) => {
			const entries = current.config.ruleSets;
			let next: RuleSetSchema.Type[];
			if (replacement === undefined) next = entries.filter(({ uid }) => uid !== identity.uid);
			else if (identity.isNew)
				next = [
					...entries,
					replacement,
				];
			else next = entries.map((entry) => (entry.uid === identity.uid ? replacement : entry));
			return {
				...serializeGameConfigFn(current.config),
				ruleSets: next,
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
				to: "./rulesets",
				params: {
					projectId: project.projectId,
				},
			}),
			detail: router.buildLocation({
				from: studioEntry,
				to: "./rulesets/$ruleSetUid/detail",
				params: {
					projectId: project.projectId,
					ruleSetUid: identity.uid,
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
					identity.isNew ? "./rulesets/new" : "./rulesets/$ruleSetUid/form",
					"preserve",
				) &&
			isMatching(
				identity.isNew
					? {
							projectId: project.projectId,
						}
					: {
							projectId: project.projectId,
							ruleSetUid: identity.uid,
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
		commandName: "ruleSet",
		uid: identity.uid,
		isNew: identity.isNew,
		fallback: ruleSet ?? identity.seed,
		schema: RuleSetSchema,
		readDefinitionFn,
		replaceConfigFn,
		listLocation: locations.list,
		detailLocation: locations.detail,
		ownsRouteFn,
		returnToDetail: true,
	});
	return draft;
};
