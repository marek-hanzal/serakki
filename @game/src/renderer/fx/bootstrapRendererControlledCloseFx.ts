import { Effect, Exit, type ManagedRuntime, Scope } from "effect";
import { waitForActiveViewTransitionFx } from "~/routing/fx/waitForActiveViewTransitionFx";

import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

interface ExitRouter {
	readonly state: {
		readonly status: string;
		readonly matches: ReadonlyArray<{
			readonly routeId: string;
			readonly status: string;
			readonly loaderData?: unknown;
		}>;
	};
	readonly navigate: (options: {
		readonly replace: true;
		readonly to: "/action/exit";
	}) => Promise<unknown>;
}

interface Props {
	readonly lifecycle: Pick<
		Window["serakki"]["lifecycle"],
		"onBeforeCloseFn" | "onBeforeCloseReadyFn"
	>;
	readonly rendererRuntime: Pick<
		ManagedRuntime.ManagedRuntime<GameDirectoryCatalog | GameEngineResourceFx, never>,
		"runPromise"
	>;
	readonly router: ExitRouter;
}

/**
 * Bootstraps the renderer-owned half of the native close handshake.
 *
 * The first callback requests the Game owner's one idempotent close, which
 * refuses every later open, then waits for catalog operations. When a Game was
 * closed it presents the terminal exit route, whose loader receipt is the exact
 * close result; the second callback requires that receipt to still own the
 * route after its visible View Transition. This owner never saves or disposes
 * a Game itself.
 */
export const bootstrapRendererControlledCloseFx = Effect.fn("bootstrapRendererControlledCloseFx")(
	({ lifecycle, rendererRuntime, router }: Props) =>
		Effect.gen(function* () {
			const scope = yield* Scope.fork(yield* Scope.Scope);
			yield* Effect.gen(function* () {
				let exitReceipt: GameEngineResourceFx.CloseResult | undefined;
				const assertTerminalRouteFn = (result: GameEngineResourceFx.CloseResult) => {
					if (
						router.state.status !== "idle" ||
						!router.state.matches.some(
							(match) =>
								match.routeId === "/_app/action/exit" &&
								match.status === "success" &&
								match.loaderData === result,
						)
					)
						throw new Error(
							"Native close did not reach its exact terminal Game route.",
						);
				};

				yield* Effect.acquireRelease(
					Effect.sync(() =>
						lifecycle.onBeforeCloseFn(async () => {
							exitReceipt = undefined;
							const result = await rendererRuntime.runPromise(
								GameEngineResourceFx.pipe(
									Effect.flatMap((service) => service.closeFx),
								),
							);
							await rendererRuntime.runPromise(
								GameDirectoryCatalog.pipe(
									Effect.flatMap((catalog) => catalog.awaitIdleFx),
								),
							);
							if (result.type === "none") return;
							await router.navigate({
								to: "/action/exit",
								replace: true,
							});
							assertTerminalRouteFn(result);
							exitReceipt = result;
						}),
					),
					(removeFn) => Effect.sync(removeFn),
				);
				yield* Effect.acquireRelease(
					Effect.sync(() =>
						lifecycle.onBeforeCloseReadyFn(async () => {
							const result = exitReceipt;
							if (result === undefined) return;
							assertTerminalRouteFn(result);
							// Visible close retains the completed paint; hidden close can finish without renderer frames.
							await rendererRuntime.runPromise(waitForActiveViewTransitionFx());
							assertTerminalRouteFn(result);
						}),
					),
					(removeFn) => Effect.sync(removeFn),
				);
			}).pipe(
				Effect.provideService(Scope.Scope, scope),
				Effect.onError((cause) => Scope.close(scope, Exit.failCause(cause))),
			);
		}),
);
