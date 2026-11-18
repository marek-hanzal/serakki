import { Effect, SubscriptionRef } from "effect";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { readMajorFn } from "~/game-version/fn/readMajorFn";
import type { StudioProjectBuildSchema } from "~/studio-build/schema/StudioProjectBuildSchema";

/** Admits, rereads, and installs one exact Studio Build against current catalog truth. */
export const installBuiltStudioGameDirectoryFx = Effect.fn("installBuiltStudioGameDirectoryFx")(
	function* ({
		artifact,
		catalog,
	}: {
		readonly artifact: StudioProjectBuildSchema.Type;
		readonly catalog: GameDirectoryCatalog;
	}) {
		const contentHash = artifact.contentHash;
		const catalogState = yield* SubscriptionRef.get(catalog.state);
		if (catalogState.type !== "ready") {
			return yield* Effect.fail(new Error("Game catalog is not ready."));
		}
		const installed = catalogState.games.find(
			({ packageId }) => packageId === artifact.projectId,
		);
		if (
			installed !== undefined &&
			readMajorFn(installed.version).major !== readMajorFn(artifact.version).major
		) {
			return yield* Effect.fail(
				new Error("The registered game has a different gameplay major version."),
			);
		}
		return yield* catalog.installFx({
			packageId: artifact.projectId,
			expectedRevision: artifact.revision,
			contentHash,
			expectedCurrent:
				installed === undefined
					? null
					: {
							packageId: installed.packageId,
							contentHash: installed.contentHash,
							version: installed.version,
						},
		});
	},
);
