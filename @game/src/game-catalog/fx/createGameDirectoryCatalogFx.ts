import { Cause, Effect, Exit, Semaphore, SubscriptionRef } from "effect";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";

/** Creates one shared catalog owner over authoritative GameDirectory storage operations. */
export const createGameDirectoryCatalogFx = Effect.fn("createGameDirectoryCatalogFx")(() =>
	Effect.gen(function* () {
		const storage = yield* GameDirectoryStorage;
		const lock = yield* Semaphore.make(1);
		const state = yield* SubscriptionRef.make<GameDirectoryCatalog.State>({
			type: "loading",
		});

		const { listFx, importFx, removeFx } = storage;
		const publishCatalogFx = Effect.exit(listFx).pipe(
			Effect.tap((catalog) =>
				SubscriptionRef.set(
					state,
					Exit.isSuccess(catalog)
						? {
								type: "ready",
								games: catalog.value,
							}
						: {
								type: "failed",
								error: Cause.squash(catalog.cause),
							},
				),
			),
		);
		// Every mutation re-lists, so the published catalog reflects storage even after a failed operation.
		const runCatalogOperationFx = <Result>(operationFx: Effect.Effect<Result, unknown, never>) =>
			lock.withPermits(1)(
				Effect.gen(function* () {
					const operation = yield* Effect.exit(operationFx);
					yield* publishCatalogFx;
					return yield* operation;
				}).pipe(Effect.uninterruptible),
			);

		return {
			awaitIdleFx: lock.withPermits(1)(Effect.void),
			state,
			refreshFx: lock.withPermits(1)(
				publishCatalogFx.pipe(Effect.flatMap((catalog) => catalog)),
			),
			importFileFx: Effect.fn("GameDirectoryCatalog.importFileFx")((sourcePath: string) =>
				runCatalogOperationFx(Effect.suspend(() => importFx(sourcePath))),
			),
			removeFx: Effect.fn("GameDirectoryCatalog.removeFx")((packageId: string) =>
				runCatalogOperationFx(Effect.suspend(() => removeFx(packageId))),
			),
		} satisfies GameDirectoryCatalog;
	}),
);
