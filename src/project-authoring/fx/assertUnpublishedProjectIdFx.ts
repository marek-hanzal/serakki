import { Effect } from "effect";
import { readHttpPackCatalogFx } from "~/pack-catalog/fx/readHttpPackCatalogFx";
import { ProjectRepositoryError } from "../error/ProjectRepositoryError";

/** Creation rejects exact IDs already present in a published catalog. */
export const assertUnpublishedProjectIdFx = Effect.fn("assertUnpublishedProjectIdFx")(function* (
	projectId: string,
	catalogUrls: readonly string[],
	fetchFn: typeof fetch = fetch,
) {
	if (catalogUrls.length === 0)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "create-project",
				message: "Published Serapack catalogs are not configured.",
			}),
		);
	const catalogs = yield* Effect.forEach(
		[
			...new Set(catalogUrls),
		],
		(url) =>
			readHttpPackCatalogFx({
				url,
				fetchFn,
			}),
		{
			concurrency: "unbounded",
		},
	).pipe(
		Effect.mapError(
			(cause) =>
				new ProjectRepositoryError({
					operation: "create-project",
					message: "Could not check published Serapack IDs. Try again.",
					cause,
				}),
		),
	);
	if (catalogs.some((catalog) => catalog.games.some((game) => game.projectId === projectId)))
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "create-project",
				reason: "published-id",
				message: "A published Serapack already uses this ID.",
			}),
		);
});
