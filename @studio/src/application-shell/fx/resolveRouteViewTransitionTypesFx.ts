import { Effect } from "effect";
import { match } from "ts-pattern";

type TransitionMatch = {
	readonly routeId: string;
	readonly params: Record<string, unknown>;
};

type VisualRouteId = "about" | "projects" | "studio" | "main-menu" | "settings" | "startup";

const resolveVisualRouteIdFn = (routeId: TransitionMatch["routeId"]): VisualRouteId | undefined =>
	match(routeId)
		.with("/desktop/", () => "startup" as const)
		.with("/desktop/_launcher/main-menu", () => "main-menu" as const)
		.with("/desktop/_launcher/settings", () => "settings" as const)
		.with("/desktop/_launcher/about", () => "about" as const)
		.with("/desktop/_launcher/projects", () => "projects" as const)
		.with("/desktop/studio/$projectId", () => "studio" as const)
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

const isHeroRouteFn = (route: VisualRouteId) => route !== "studio";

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
