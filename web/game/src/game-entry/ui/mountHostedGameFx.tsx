import { RegistryContext } from "@effect/atom-react";
import { Effect, Result } from "effect";
import { createRoot } from "react-dom/client";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { Canvas } from "~/ui/ui/Canvas";
import { GameEntrySchema } from "../schema/GameEntrySchema";
import { HostedGameLayer } from "../layer/HostedGameLayer";
import { bootstrapHostedGameFx } from "../fx/bootstrapHostedGameFx";
import { HostedGameApp } from "./HostedGameApp";

/** Acquires this admitted document's Game runtime and retains it in the document Scope. */
export const mountHostedGameFx = Effect.fn("mountHostedGameFx")(function* ({
	element,
	apiUrl,
	myUrl,
	fetchFn,
}: {
	readonly element: HTMLElement;
	readonly apiUrl: string;
	readonly myUrl: string;
	readonly fetchFn: typeof fetch;
}) {
	yield* Effect.acquireRelease(RendererRuntime.installFx(HostedGameLayer(apiUrl, fetchFn)), () =>
		RendererRuntime.disposeEffect.pipe(
			Effect.ensuring(Effect.sync(() => RendererAtomRegistry.dispose())),
		),
	);
	const root = yield* Effect.acquireRelease(
		Effect.sync(() => createRoot(element)),
		(root) => Effect.sync(() => root.unmount()),
	);
	const translator = createTranslatorFn({
		translations: {},
	});
	root.render(
		<div className="grid size-full place-items-center bg-canvas text-foreground">
			Opening Serakki…
		</div>,
	);

	yield* RendererRuntime.contextEffect;
	yield* Effect.promise(() => RendererRuntime.runPromise(bootstrapHostedGameFx()));
	const query = new URLSearchParams(window.location.search);
	const packageId = query.get("packageId");
	const entry = GameEntrySchema.parse({
		packageId:
			packageId === null
				? undefined
				: Result.getOrThrowWith(
						decodeRouteIdFn(packageId),
						(message) => new Error(message),
					),
		newGame: query.get("newGame") === "true",
	});
	root.render(
		<RegistryContext.Provider value={RendererAtomRegistry}>
			<TranslationContext.Provider value={translator}>
				<Canvas>
					<HostedGameApp
						entry={entry}
						myUrl={myUrl}
					/>
				</Canvas>
			</TranslationContext.Provider>
		</RegistryContext.Provider>,
	);
});
