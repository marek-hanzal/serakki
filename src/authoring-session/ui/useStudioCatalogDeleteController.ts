import { RegistryContext, useAtomSet, useAtomValue } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import * as Atom from "effect/reactivity/Atom";
import { use, useCallback, useMemo } from "react";
import { isMatching, match } from "ts-pattern";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioFormNavigation } from "~/authoring-shell/ui/useStudioFormNavigation";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

const catalogRoutes = {
	ruleSets: {
		list: "./rulesets",
		remove: "./rulesets/$ruleSetUid/detail/delete",
		param: "ruleSetUid",
	},
	conditions: {
		list: "./conditions",
		remove: "./conditions/$conditionUid/detail/delete",
		param: "conditionUid",
	},
	influences: {
		list: "./influences",
		remove: "./influences/$influenceUid/detail/delete",
		param: "influenceUid",
	},
} as const;

export namespace useStudioCatalogDeleteController {
	export interface Props {
		readonly catalog: keyof typeof catalogRoutes;
		readonly uid: string;
		readonly canDelete: boolean;
	}
	export interface Output {
		readonly pending: boolean;
		readonly error: unknown;
		readonly deleteFn: () => Promise<void>;
	}
}

/** Saved catalogue deletion has no draft; admitted persistence departs before publishing its result. */
export const useStudioCatalogDeleteController = ({
	catalog,
	uid,
	canDelete,
}: useStudioCatalogDeleteController.Props): useStudioCatalogDeleteController.Output => {
	const project = useStudioProject();
	const registry = use(RegistryContext);
	const router = useRouter();
	const studioEntry = useStudioEntry();
	const route = catalogRoutes[catalog];
	const navigation = useStudioFormNavigation({
		projectId: project.projectId,
		identity: `delete:${catalog}:${uid}`,
	});
	const commandAtom = useMemo(
		() => RendererCommandRuntime.fn(saveProjectConfigFx).pipe(Atom.setIdleTTL(0)),
		[
			project.projectId,
			catalog,
			uid,
		],
	);
	const result = useAtomValue(commandAtom);
	const saveFn = useAtomSet(commandAtom, {
		mode: "promise",
	});
	const ownsSourceFn = useCallback(
		() =>
			navigation.canActFn() &&
			registry.get(StudioProjectAtom(project.projectId)) === project &&
			router.matchRoutes(router.state.location).some(
				(entry) =>
					entry.routeId === resolvePath(studioEntry, route.remove, "preserve") &&
					isMatching(
						{
							projectId: project.projectId,
							[route.param]: uid,
						},
						entry.params,
					),
			),
		[
			navigation.canActFn,
			registry,
			project,
			router,
			studioEntry,
			route,
			uid,
		],
	);
	return {
		pending: result.waiting,
		error: RendererRuntime.runSync(readSettledAsyncResultErrorFx(result)),
		deleteFn: async () => {
			if (!canDelete || !ownsSourceFn() || registry.get(commandAtom).waiting) return;
			const replacement = match(catalog)
				.with("ruleSets", () => ({
					ruleSets: project.config.ruleSets.filter((entry) => entry.uid !== uid),
				}))
				.with("conditions", () => ({
					conditions: project.config.conditions.filter((entry) => entry.uid !== uid),
				}))
				.with("influences", () => ({
					influences: project.config.influences.filter((entry) => entry.uid !== uid),
				}))
				.exhaustive();
			try {
				await saveFn({
					projectId: project.projectId,
					expectedRevision: project.revision,
					config: {
						...serializeGameConfigFn(project.config),
						...replacement,
					},
					onCommittedFn: async () => {
						if (!ownsSourceFn()) return;
						await navigation.navigateFn(
							router.buildLocation({
								from: studioEntry,
								to: route.list,
								params: {
									projectId: project.projectId,
								},
							}),
							true,
						);
					},
				});
			} catch {
				// The command Atom retains typed rejection or escalates the exact defect on render.
			}
		},
	};
};
