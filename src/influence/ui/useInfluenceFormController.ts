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
import { InfluenceSchema } from "~/influence/schema/InfluenceSchema";
import { readInfluenceUsesFn } from "~/influence/fn/readInfluenceUsesFn";

export namespace useInfluenceFormController {
	export interface Props {
		readonly influenceUid?: string;
		readonly influence?: InfluenceSchema.Type;
	}
	export type Draft = Omit<InfluenceSchema.Type, "modifier"> & {
		readonly modifier?: InfluenceSchema.Type["modifier"];
	};
	export interface Output {
		readonly draft: useStudioCatalogEntryDraft.Output<Draft>;
		readonly consumers: ReadonlyArray<readInfluenceUsesFn.Use>;
	}
}

/** Binds one catalogue definition to the shared revision-pinned Studio draft lifetime. */
export const useInfluenceFormController = ({
	influenceUid,
	influence,
}: useInfluenceFormController.Props): useInfluenceFormController.Output => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const [identity] = useState(() => {
		const uid =
			influenceUid ??
			RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
		return {
			uid,
			isNew: influenceUid === undefined,
			seed:
				influence ??
				({
					uid,
					title: "",
					conditionUid: "",
					modifier: undefined,
				} satisfies useInfluenceFormController.Draft),
		};
	});
	const readDefinitionFn = useCallback(
		(current: ProjectPayloadSchema.Type) =>
			current.config.influences.find(({ uid }) => uid === identity.uid),
		[
			identity.uid,
		],
	);
	const replaceConfigFn = useCallback(
		(current: ProjectPayloadSchema.Type, replacement: InfluenceSchema.Type | undefined) => {
			const entries = current.config.influences;
			let next: InfluenceSchema.Type[];
			if (replacement === undefined) next = entries.filter(({ uid }) => uid !== identity.uid);
			else if (identity.isNew)
				next = [
					...entries,
					replacement,
				];
			else next = entries.map((entry) => (entry.uid === identity.uid ? replacement : entry));
			return {
				...serializeGameConfigFn(current.config),
				influences: next,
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
				to: "./influences",
				params: {
					projectId: project.projectId,
				},
			}),
			detail: router.buildLocation({
				from: studioEntry,
				to: "./influences/$influenceUid/detail",
				params: {
					projectId: project.projectId,
					influenceUid: identity.uid,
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
					identity.isNew ? "./influences/new" : "./influences/$influenceUid/detail",
					"preserve",
				) &&
			isMatching(
				identity.isNew
					? {
							projectId: project.projectId,
						}
					: {
							projectId: project.projectId,
							influenceUid: identity.uid,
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
	const draft = useStudioCatalogEntryDraft<
		useInfluenceFormController.Draft,
		InfluenceSchema.Type
	>({
		commandName: "influence",
		uid: identity.uid,
		isNew: identity.isNew,
		fallback: influence ?? identity.seed,
		schema: InfluenceSchema,
		readDefinitionFn,
		replaceConfigFn,
		listLocation: locations.list,
		detailLocation: locations.detail,
		ownsRouteFn,
	});
	const consumers = useMemo(
		() => readInfluenceUsesFn(identity.uid, project.config),
		[
			identity.uid,
			project.config,
		],
	);
	return {
		draft,
		consumers,
	};
};
