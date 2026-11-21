import { Effect } from "effect";
import { match } from "ts-pattern";

type TransitionMatch = {
	readonly routeId: string;
};

const isPublicDocumentFn = (matches: ReadonlyArray<TransitionMatch>) =>
	matches.some((route) =>
		match(route.routeId)
			.with(
				"/",
				"/legal/license",
				"/legal/privacy",
				"/credits",
				"/timeline",
				"/changelog",
				() => true,
			)
			.otherwise(() => false),
	);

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
		Effect.sync(() =>
			fromMatches !== undefined &&
			pathChanged &&
			isPublicDocumentFn(fromMatches) &&
			isPublicDocumentFn(toMatches)
				? [
						"serakki-site",
					]
				: false,
		),
);
