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
		.with("/desktop/", () => "startup" as const)
		.with("/desktop/_launcher/main-menu", () => "main-menu" as const)
		.with("/desktop/_launcher/settings", () => "settings" as const)
		.with("/desktop/_launcher/about", () => "about" as const)
		.with("/desktop/_launcher/games", () => "games" as const)
		.with("/desktop/game/$packageId/_scene/board", () => "board" as const)
		.with("/desktop/enter-game/$packageId", () => "entry" as const)
		.with(
			"/desktop/action/discard-failed-game",
			"/desktop/action/load-game/$packageId",
			"/desktop/action/recover-game-save",
			"/desktop/game/$packageId/action/exit",
			"/desktop/game/$packageId/action/leave",
			"/desktop/game/$packageId/action/load",
			"/desktop/game/$packageId/action/reset",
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
