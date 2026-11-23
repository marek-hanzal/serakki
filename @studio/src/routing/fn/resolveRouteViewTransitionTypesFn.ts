import { match } from "ts-pattern";

type TransitionMatch = {
	readonly routeId: string;
	readonly params: Record<string, unknown>;
};

/** Only ids whose pairs the route stylesheets read stay distinct; other launcher surfaces share `launcher`. */
type VisualRouteId = "launcher" | "main-menu" | "settings" | "startup" | "studio";

const resolveVisualRouteIdFn = (routeId: TransitionMatch["routeId"]): VisualRouteId | undefined =>
	match(routeId)
		.with("/_app/", () => "startup" as const)
		.with("/_app/_launcher/main-menu", () => "main-menu" as const)
		.with("/_app/_launcher/settings", () => "settings" as const)
		.with("/_app/_launcher/about", "/_app/_launcher/projects", () => "launcher" as const)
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

/** Studio projects share the Game stylesheet's board scene. */
const readSceneFn = (route: VisualRouteId) => (route === "studio" ? "board" : "launcher");

/** Selects one explicit pair plus one broad scene relationship for every visible route change. */
export const resolveRouteViewTransitionTypesFn = ({
	fromMatches,
	toMatches,
	pathChanged,
}: {
	readonly fromMatches?: ReadonlyArray<TransitionMatch>;
	readonly toMatches: ReadonlyArray<TransitionMatch>;
	readonly pathChanged: boolean;
}): Array<string> | false => {
	if (fromMatches === undefined || !pathChanged) return false;
	if (isSameStudioArtworkDetailTransitionFn(fromMatches, toMatches)) return false;
	const from = readVisualRouteIdFn(fromMatches);
	const to = readVisualRouteIdFn(toMatches);
	if (from === undefined || to === undefined) return false;
	const pair = `${from}-to-${to}`;
	const sceneRelationship = `${readSceneFn(from)}-to-${readSceneFn(to)}`;
	return pair === sceneRelationship
		? [
				"serakki-route",
				sceneRelationship,
			]
		: [
				"serakki-route",
				sceneRelationship,
				pair,
			];
};
