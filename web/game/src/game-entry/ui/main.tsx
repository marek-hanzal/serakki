import { RegistryContext } from "@effect/atom-react";
import { Effect, Result } from "effect";
import { createRoot } from "react-dom/client";
import { z } from "zod";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { Canvas } from "~/ui/ui/Canvas";
import { GameEntrySchema } from "../schema/GameEntrySchema";
import { HostedGameLayer } from "../layer/HostedGameLayer";
import { bootstrapHostedGameFx } from "../fx/bootstrapHostedGameFx";
import { GameFailure, HostedGameApp } from "./HostedGameApp";
import "../style/main.css";

const element = document.getElementById("root");
if (element === null) throw new Error("The Game document has no mount element.");
const root = createRoot(element);
const translator = createTranslatorFn({
	translations: {},
});
const myUrl = z.url().parse(import.meta.env.VITE_SERAKKI_MY_URL);
const apiUrl = z.url().parse(import.meta.env.VITE_SERAKKI_API_URL);
root.render(
	<div className="grid size-full place-items-center bg-canvas text-foreground">
		Opening Serakki…
	</div>,
);

void Effect.runPromise(
	Effect.gen(function* () {
		yield* RendererRuntime.installFx(HostedGameLayer(apiUrl));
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
	}),
).catch((error) => {
	console.error("Game renderer failed to start.", error);
	root.render(
		<Canvas>
			<GameFailure
				error={error}
				myUrl={myUrl}
			/>
		</Canvas>,
	);
});

window.addEventListener("pagehide", (event) => {
	if (event.persisted) return;
	root.unmount();
	void RendererRuntime.dispose().finally(() => RendererAtomRegistry.dispose());
});
if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
