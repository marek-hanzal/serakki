import type { MakeRouteMatchUnion } from "@tanstack/react-router";
import { Effect } from "effect";
import { match } from "ts-pattern";

type VisualRouteId =
	| "about"
	| "action"
	| "serapacks"
	| "board"
	| "cheats"
	| "editor"
	| "main-menu"
	| "settings"
	| "startup";

const resolveVisualRouteIdFn = (
	routeId: MakeRouteMatchUnion["routeId"],
): VisualRouteId | undefined =>
	match(routeId)
		.with("/", () => "startup" as const)
		.with("/_launcher/main-menu", () => "main-menu" as const)
		.with("/_launcher/settings", () => "settings" as const)
		.with("/_launcher/about", () => "about" as const)
		.with("/_launcher/serapacks", "/editor", () => "serapacks" as const)
		.with("/editor/$projectId", () => "editor" as const)
		.with("/game/$packageId/_scene/board", () => "board" as const)
		.with("/game/$packageId/cheats", () => "cheats" as const)
		.with(
			"/action/discard-failed-game",
			"/action/load-game/$packageId",
			"/action/recover-game-save",
			"/game/$packageId/action/exit",
			"/game/$packageId/action/leave",
			"/game/$packageId/action/load",
			"/game/$packageId/action/reset",
			() => "action" as const,
		)
		.otherwise(() => undefined);

const readVisualRouteIdFn = (matches: ReadonlyArray<MakeRouteMatchUnion>) => {
	for (const route of matches.slice().reverse()) {
		const visualRoute = resolveVisualRouteIdFn(route.routeId);
		if (visualRoute !== undefined) return visualRoute;
	}
	return undefined;
};

const isSameEditorArtworkDetailTransitionFn = (
	from: ReadonlyArray<MakeRouteMatchUnion>,
	to: ReadonlyArray<MakeRouteMatchUnion>,
) => {
	const fromDetail = from.find(
		(route) => route.routeId === "/editor/$projectId/artwork/$resourceUid/detail",
	);
	const toDetail = to.find(
		(route) => route.routeId === "/editor/$projectId/artwork/$resourceUid/detail",
	);
	return (
		fromDetail !== undefined &&
		toDetail !== undefined &&
		fromDetail.params.projectId === toDetail.params.projectId &&
		fromDetail.params.resourceUid === toDetail.params.resourceUid
	);
};

const isHeroRouteFn = (route: VisualRouteId) =>
	route !== "board" && route !== "cheats" && route !== "editor";

/** Selects one explicit pair plus one broad scene relationship for every visible route change. */
export const resolveRouteViewTransitionTypesFx = Effect.fn("resolveRouteViewTransitionTypesFx")(
	({
		fromMatches,
		toMatches,
		pathChanged,
	}: {
		readonly fromMatches?: ReadonlyArray<MakeRouteMatchUnion>;
		readonly toMatches: ReadonlyArray<MakeRouteMatchUnion>;
		readonly pathChanged: boolean;
	}) =>
		Effect.sync(() => {
			if (fromMatches === undefined || !pathChanged) return false;
			if (isSameEditorArtworkDetailTransitionFn(fromMatches, toMatches)) return false;
			const from = readVisualRouteIdFn(fromMatches);
			const to = readVisualRouteIdFn(toMatches);
			if (from === undefined || to === undefined) {
				throw new Error("Missing View Transition classification for matched route.");
			}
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
