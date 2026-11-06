import type { MakeRouteMatchUnion } from "@tanstack/react-router";
import { Effect } from "effect";
import { match } from "ts-pattern";

type VisualRouteId =
	| "about"
	| "action"
	| "games"
	| "board"
	| "entry"
	| "studio"
	| "main-menu"
	| "settings"
	| "startup";

const resolveVisualRouteIdFn = (
	routeId: MakeRouteMatchUnion["routeId"],
): VisualRouteId | undefined =>
	match(routeId)
		.with("/desktop/", () => "startup" as const)
		.with("/desktop/_launcher/main-menu", () => "main-menu" as const)
		.with("/desktop/_launcher/settings", () => "settings" as const)
		.with("/desktop/_launcher/about", () => "about" as const)
		.with("/desktop/_launcher/games", "/desktop/studio", () => "games" as const)
		.with("/desktop/studio/$projectId", () => "studio" as const)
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

const readVisualRouteIdFn = (matches: ReadonlyArray<MakeRouteMatchUnion>) => {
	for (const route of matches.slice().reverse()) {
		const visualRoute = resolveVisualRouteIdFn(route.routeId);
		if (visualRoute !== undefined) return visualRoute;
	}
	return undefined;
};

const isPublicDocumentFn = (matches: ReadonlyArray<MakeRouteMatchUnion>) =>
	matches.some((route) =>
		match(route.routeId)
			.with(
				"/",
				"/login",
				"/register",
				"/legal/license",
				"/legal/terms",
				"/legal/privacy",
				// @PLAYTEST Keep this entry only while the public playtest route remains available.
				"/legal/playtest",
				"/credits",
				"/timeline",
				"/changelog",
				() => true,
			)
			.otherwise(() => false),
	);

const isAccountDocumentFn = (matches: ReadonlyArray<MakeRouteMatchUnion>) =>
	matches.some((route) => route.routeId === "/login" || route.routeId === "/register");

const isSameStudioArtworkDetailTransitionFn = (
	from: ReadonlyArray<MakeRouteMatchUnion>,
	to: ReadonlyArray<MakeRouteMatchUnion>,
) => {
	const fromDetail = from.find(
		(route) => route.routeId === "/desktop/studio/$projectId/artwork/$resourceUid/detail",
	);
	const toDetail = to.find(
		(route) => route.routeId === "/desktop/studio/$projectId/artwork/$resourceUid/detail",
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

const isHeroRouteFn = (route: VisualRouteId) => route !== "board" && route !== "studio";

const readHostedPackageIdFn = (matches: ReadonlyArray<MakeRouteMatchUnion>) => {
	for (const route of matches) {
		if (route.routeId === "/my/game/$packageId") return route.params.packageId;
	}
	return undefined;
};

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
			if (isPublicDocumentFn(fromMatches) && isPublicDocumentFn(toMatches)) {
				if (isAccountDocumentFn(fromMatches) && isAccountDocumentFn(toMatches)) {
					return [
						"serakki-site",
						"serakki-account",
					];
				}
				return [
					"serakki-site",
				];
			}
			if (isSameStudioArtworkDetailTransitionFn(fromMatches, toMatches)) return false;
			if (
				fromMatches.some((route) => route.routeId === "/my") &&
				toMatches.some((route) => route.routeId === "/my") &&
				readHostedPackageIdFn(fromMatches) !== readHostedPackageIdFn(toMatches)
			)
				return [
					"serakki-entry",
				];
			const from = readVisualRouteIdFn(fromMatches);
			const to = readVisualRouteIdFn(toMatches);
			if (from === undefined || to === undefined) {
				return false;
			}
			// biome-ignore lint/plugin/review-if-heavy-block: Document transitions and exact project or package changes take precedence before classifying the remaining visual route pair.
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
