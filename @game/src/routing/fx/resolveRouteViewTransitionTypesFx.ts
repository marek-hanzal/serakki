import { Effect } from "effect";
import { match } from "ts-pattern";

type TransitionMatch = {
	readonly routeId: string;
	readonly params: Record<string, unknown>;
};

type VisualRouteId =
	| "about"
	| "action"
	| "games"
	| "board"
	| "entry"
	| "main-menu"
	| "settings"
	| "startup";

const resolveVisualRouteIdFn = (routeId: TransitionMatch["routeId"]): VisualRouteId | undefined =>
	match(routeId)
		.with("/_app/", () => "startup" as const)
		.with("/_app/_launcher/main-menu", () => "main-menu" as const)
		.with("/_app/_launcher/settings", () => "settings" as const)
		.with("/_app/_launcher/about", () => "about" as const)
		.with("/_app/_launcher/games", () => "games" as const)
		.with("/_app/game/$packageId/_scene/board", () => "board" as const)
		.with("/_app/enter-game/$packageId", () => "entry" as const)
		.with(
			"/_app/action/discard-failed-game",
			"/_app/action/load-game/$packageId",
			"/_app/action/recover-game-save",
			"/_app/game/$packageId/action/exit",
			"/_app/game/$packageId/action/leave",
			"/_app/game/$packageId/action/load",
			"/_app/game/$packageId/action/reset",
			() => "action" as const,
		)
		.otherwise(() => undefined);

const readVisualRouteIdFn = (matches: ReadonlyArray<TransitionMatch>) => {
	for (const route of matches.slice().reverse()) {
		const visualRoute = resolveVisualRouteIdFn(route.routeId);
		if (visualRoute !== undefined) return visualRoute;
	}
	return undefined;
};

const isHeroRouteFn = (route: VisualRouteId) => route !== "board";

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
			const from = readVisualRouteIdFn(fromMatches);
			const to = readVisualRouteIdFn(toMatches);
			if (from === undefined || to === undefined) {
				return false;
			}
			if (from === "entry" || to === "entry")
				return [
					"serakki-entry",
					`${from}-to-${to}`,
				];
			const sceneRelationship = match({
				fromHero: isHeroRouteFn(from),
				toHero: isHeroRouteFn(to),
			})
				.with(
					{
						fromHero: true,
						toHero: true,
					},
					() => "hero-to-hero" as const,
				)
				.with(
					{
						fromHero: true,
						toHero: false,
					},
					() => "hero-to-board" as const,
				)
				.with(
					{
						fromHero: false,
						toHero: true,
					},
					() => "board-to-hero" as const,
				)
				.with(
					{
						fromHero: false,
						toHero: false,
					},
					() => "board-to-board" as const,
				)
				.exhaustive();
			const pair = `${from}-to-${to}`;
			const types =
				pair === sceneRelationship
					? [
							"serakki-route",
							sceneRelationship,
						]
					: [
							"serakki-route",
							sceneRelationship,
							pair,
						];
			return types;
		}),
);
