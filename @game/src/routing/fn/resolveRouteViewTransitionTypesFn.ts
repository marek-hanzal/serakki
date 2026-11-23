import { match } from "ts-pattern";

type TransitionMatch = {
	readonly routeId: string;
	readonly params: Record<string, unknown>;
};

/** Only ids whose pairs the route stylesheet reads stay distinct; other launcher surfaces share `launcher`. */
type VisualRouteId = "board" | "entry" | "launcher" | "main-menu" | "settings" | "startup";

const resolveVisualRouteIdFn = (routeId: TransitionMatch["routeId"]): VisualRouteId | undefined =>
	match(routeId)
		.with("/_app/", () => "startup" as const)
		.with("/_app/_launcher/main-menu", () => "main-menu" as const)
		.with("/_app/_launcher/settings", () => "settings" as const)
		.with("/_app/game/$packageId/_scene/board", () => "board" as const)
		.with("/_app/enter-game/$packageId", () => "entry" as const)
		.with(
			"/_app/_launcher/about",
			"/_app/_launcher/games",
			"/_app/action/discard-failed-game",
			"/_app/action/load-game/$packageId",
			"/_app/action/exit",
			"/_app/game/$packageId/action/leave",
			"/_app/game/$packageId/action/load",
			"/_app/game/$packageId/action/reset",
			() => "launcher" as const,
		)
		.otherwise(() => undefined);

const readVisualRouteIdFn = (matches: ReadonlyArray<TransitionMatch>) => {
	for (const route of matches.slice().reverse()) {
		const visualRoute = resolveVisualRouteIdFn(route.routeId);
		if (visualRoute !== undefined) return visualRoute;
	}
	return undefined;
};

const readSceneFn = (route: VisualRouteId) => (route === "board" ? "board" : "launcher");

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
	const from = readVisualRouteIdFn(fromMatches);
	const to = readVisualRouteIdFn(toMatches);
	if (from === undefined || to === undefined) return false;
	const pair = `${from}-to-${to}`;
	if (from === "entry" || to === "entry")
		return [
			"serakki-entry",
			pair,
		];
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
