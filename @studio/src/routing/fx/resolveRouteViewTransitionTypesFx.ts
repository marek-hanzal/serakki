import { Effect } from "effect";
import { match } from "ts-pattern";

type TransitionMatch = {
	readonly routeId: string;
	readonly params: Record<string, unknown>;
};

type VisualRouteId = "about" | "projects" | "studio" | "main-menu" | "settings" | "startup";

const resolveVisualRouteIdFn = (routeId: TransitionMatch["routeId"]): VisualRouteId | undefined =>
	match(routeId)
		.with("/_app/", () => "startup" as const)
		.with("/_app/_launcher/main-menu", () => "main-menu" as const)
		.with("/_app/_launcher/settings", () => "settings" as const)
		.with("/_app/_launcher/about", () => "about" as const)
		.with("/_app/_launcher/projects", () => "projects" as const)
		.with("/_app/studio/$projectId", () => "studio" as const)
		.otherwise(() => undefined);

const readVisualRouteIdFn = (matches: ReadonlyArray<TransitionMatch>) => {
	for (const route of matches.slice().reverse()) {
		const visualRoute = resolveVisualRouteIdFn(route.routeId);
		if (visualRoute !== undefined) return visualRoute;
	}
	return undefined;
};

const isSameStudioArtworkDetailTransitionFn = (
	from: ReadonlyArray<TransitionMatch>,
	to: ReadonlyArray<TransitionMatch>,
) => {
	const fromDetail = from.find(
		(route) => route.routeId === "/_app/studio/$projectId/artwork/$resourceUid/detail",
	);
	const toDetail = to.find(
		(route) => route.routeId === "/_app/studio/$projectId/artwork/$resourceUid/detail",
	);
	return (
		fromDetail !== undefined &&
		toDetail !== undefined &&
		"projectId" in fromDetail.params &&
		"projectId" in toDetail.params &&
		"resourceUid" in fromDetail.params &&
		"resourceUid" in toDetail.params &&
		fromDetail.params.projectId === toDetail.params.projectId &&
		fromDetail.params.resourceUid === toDetail.params.resourceUid
	);
};

const isLauncherRouteFn = (route: VisualRouteId) => route !== "studio";

/** Selects one explicit pair plus one broad scene relationship for every visible route change. */
export const resolveRouteViewTransitionTypesFx = Effect.fn("resolveRouteViewTransitionTypesFx")(
	({
		fromMatches,
		toMatches,
		pathChanged,
	}: {
		readonly fromMatches?: ReadonlyArray<TransitionMatch>;
		readonly toMatches: ReadonlyArray<TransitionMatch>;
		readonly pathChanged: boolean;
	}) =>
		Effect.sync(() => {
			if (fromMatches === undefined || !pathChanged) return false;
			if (isSameStudioArtworkDetailTransitionFn(fromMatches, toMatches)) return false;
			const from = readVisualRouteIdFn(fromMatches);
			const to = readVisualRouteIdFn(toMatches);
			if (from === undefined || to === undefined) {
				return false;
			}
			const sceneRelationship = match({
				fromLauncher: isLauncherRouteFn(from),
				toLauncher: isLauncherRouteFn(to),
			})
				.with(
					{
						fromLauncher: true,
						toLauncher: true,
					},
					() => "launcher-to-launcher" as const,
				)
				.with(
					{
						fromLauncher: true,
						toLauncher: false,
					},
					() => "launcher-to-board" as const,
				)
				.with(
					{
						fromLauncher: false,
						toLauncher: true,
					},
					() => "board-to-launcher" as const,
				)
				.with(
					{
						fromLauncher: false,
						toLauncher: false,
					},
					() => "board-to-board" as const,
				)
				.exhaustive();
			const pair = `${from}-to-${to}`;
			return [
				"serakki-route",
				sceneRelationship,
				pair,
			];
		}),
);
