import { Effect, Exit, Scope } from "effect";
import type { RootContext } from "~/application-shell/context/RootContext";
import { createDocumentQueryClientFx } from "~/application-shell/fx/createDocumentQueryClientFx";
/** Domain route proofs inject admitted execution; document admission has its own real lifecycle suite. */
export const createTestRootContextFn = ({
	rendererRuntime,
}: {
	readonly rendererRuntime: RootContext["rendererRuntime"];
}): RootContext => {
	const documentScope = Scope.makeUnsafe();
	return {
		queryClient: Effect.runSync(createDocumentQueryClientFx(documentScope)),
		rendererRuntime,
		documentScope,
		documentRetirementFx: Scope.close(documentScope, Exit.void),
		desktopActivationFx: Effect.succeed({
			rendererRuntime,
		}),
		cloudActivationFx: Effect.die(
			new Error("Cloud admission is not part of this domain route fixture."),
		),
		editorDemoActivationFx: Effect.die(
			new Error("Demo admission is not part of this domain route fixture."),
		),
	};
};
