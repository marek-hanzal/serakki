import { Effect, Exit, Scope } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
/** Called after product unmount. Cleanup defects retain their Cause while every lower owner still retires. */
export const disposeRendererDocumentFx = Effect.fn("disposeRendererDocumentFx")(
	(scope: Scope.Closeable) =>
		Scope.close(scope, Exit.void).pipe(
			Effect.ensuring(
				Effect.suspend(() =>
					RendererRuntime.isInstalledFn() ? RendererRuntime.disposeEffect : Effect.void,
				),
			),
			Effect.ensuring(Effect.sync(() => RendererAtomRegistry.dispose())),
		),
);
