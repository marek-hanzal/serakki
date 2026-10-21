import { Cause, Effect, Exit, Option, Semaphore, SubscriptionRef } from "effect";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { importGameDirectoryFileFx } from "~/game-catalog/fx/importGameDirectoryFileFx";
import { listGamesFx } from "~/game-catalog/fx/listGamesFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";

/** Creates one shared catalog owner over authoritative GameDirectory storage operations. */
export const createGameDirectoryCatalogFx = Effect.fn("createGameDirectoryCatalogFx")(
	(props: GameDirectoryCatalog.Props = {}) =>
		Effect.gen(function* () {
			const storage = yield* GameDirectoryStorage;
			const lock = yield* Semaphore.make(1);
			const state = yield* SubscriptionRef.make<GameDirectoryCatalog.State>({
				type: "loading",
			});

			const listFx =
				props.listFx ??
				listGamesFx().pipe(Effect.provideService(GameDirectoryStorage, storage));
			const importFileDependencyFx = Effect.fn("GameDirectoryCatalog.importFileDependencyFx")(
				props.importFileFx ??
					((sourcePath: string) =>
						importGameDirectoryFileFx(sourcePath).pipe(
							Effect.provideService(GameDirectoryStorage, storage),
						)),
			);
			const installStudioBuildDependencyFx = Effect.fn(
				"GameDirectoryCatalog.installStudioBuildDependencyFx",
			)(
				props.installFx ??
					((request: {
						readonly packageId: string;
						readonly expectedRevision: number;
						readonly contentHash: string;
					}) =>
						storage.installStudioBuildFx === undefined
							? Effect.fail(new Error("Studio Build installation is unavailable."))
							: storage.installStudioBuildFx(request)),
			);
			const removeDependencyFx = Effect.fn("GameDirectoryCatalog.removeDependencyFx")(
				props.removeFx ?? ((packageId: string) => storage.removeFx(packageId)),
			);
			const publishStateFx = Effect.fn("GameDirectoryCatalog.publishStateFx")(
				(next: GameDirectoryCatalog.State) =>
					SubscriptionRef.modifySome(
						state,
						(current) =>
							[
								undefined,
								current === next ||
								(current.type === "loading" && next.type === "loading")
									? Option.none()
									: Option.some(next),
							] as const,
					),
			);
			const publishFailureFx = (cause: Cause.Cause<unknown>) =>
				Effect.gen(function* () {
					if (Cause.hasInterruptsOnly(cause)) return yield* Effect.failCause(cause);
					const failure = readExactCauseFailureFn(cause);
					if (Option.isNone(failure)) {
						yield* publishStateFx({
							type: "fatal",
							cause,
						});
						return yield* Effect.failCause(cause);
					}
					yield* publishStateFx({
						type: "failed",
						error: failure.value,
					});
				});
			const recoverCatalogFx = Effect.fn("GameDirectoryCatalog.recoverCatalogFx")(
				(cause: Cause.Cause<unknown>) =>
					Effect.gen(function* () {
						yield* publishFailureFx(cause);
						const recovery = yield* Effect.exit(listFx);
						if (Exit.isFailure(recovery)) {
							if (Option.isNone(readExactCauseFailureFn(recovery.cause)))
								return yield* publishFailureFx(recovery.cause);
							return false;
						}
						yield* publishStateFx({
							type: "ready",
							games: recovery.value,
						});
						return true;
					}),
			);
			const runCatalogOperationFx = <Result>(
				operationFx: Effect.Effect<Result, unknown, never>,
				admissionFx: Effect.Effect<void, unknown, never> = Effect.void,
				publishLoading = true,
			) =>
				lock.withPermits(1)(
					Effect.gen(function* () {
						const current = yield* SubscriptionRef.get(state);
						if (current.type === "fatal") return yield* Effect.failCause(current.cause);
						yield* admissionFx;
						return yield* Effect.gen(function* () {
							if (publishLoading)
								yield* publishStateFx({
									type: "loading",
								});
							const operation = yield* Effect.exit(operationFx);
							if (Exit.isFailure(operation)) {
								yield* recoverCatalogFx(operation.cause);
								return yield* Effect.failCause(operation.cause);
							}
							const catalog = yield* Effect.exit(listFx);
							if (Exit.isFailure(catalog)) {
								if (yield* recoverCatalogFx(catalog.cause)) return operation.value;
								return yield* Effect.failCause(catalog.cause);
							}
							yield* publishStateFx({
								type: "ready",
								games: catalog.value,
							});
							return operation.value;
						}).pipe(Effect.uninterruptible);
					}),
				);
			const admitInstallFx = Effect.fn("GameDirectoryCatalog.admitInstallFx")(
				({
					expectedCurrent,
					packageId,
				}: {
					readonly expectedCurrent: GameDirectoryCatalog.PackageSnapshot | null;
					readonly packageId: string;
				}) =>
					SubscriptionRef.get(state).pipe(
						Effect.flatMap((current) => {
							if (current.type !== "ready") {
								return Effect.fail(new Error("Game catalog is not ready."));
							}
							const installed = current.games.find(
								(directory) => directory.packageId === packageId,
							);
							const unchanged =
								expectedCurrent === null
									? installed === undefined
									: installed !== undefined &&
										installed.packageId === expectedCurrent.packageId &&
										installed.contentHash === expectedCurrent.contentHash &&
										installed.version === expectedCurrent.version;
							return unchanged
								? Effect.void
								: Effect.fail(
										new Error(
											"The registered game changed before this action could start. Try again.",
										),
									);
						}),
					),
			);

			return {
				awaitIdleFx: lock.withPermits(1)(Effect.void),
				state,
				refreshFx: runCatalogOperationFx(Effect.void, Effect.void, false),
				importFileFx: Effect.fn("GameDirectoryCatalog.importFileFx")((sourcePath: string) =>
					runCatalogOperationFx(importFileDependencyFx(sourcePath), Effect.void, false),
				),
				installFx: Effect.fn("GameDirectoryCatalog.installFx")((install) =>
					runCatalogOperationFx(
						installStudioBuildDependencyFx({
							packageId: install.packageId,
							expectedRevision: install.expectedRevision,
							contentHash: install.contentHash,
						}),
						admitInstallFx({
							expectedCurrent: install.expectedCurrent,
							packageId: install.packageId,
						}),
					),
				),
				removeFx: Effect.fn("GameDirectoryCatalog.removeFx")((packageId: string) =>
					runCatalogOperationFx(removeDependencyFx(packageId)),
				),
			} satisfies GameDirectoryCatalog;
		}),
);
