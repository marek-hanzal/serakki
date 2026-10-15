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
import { HostedGameApp } from "./HostedGameApp";
import { mountAuthenticatedDocumentFx } from "~/authentication/fx/mountAuthenticatedDocumentFx";
import "../style/main.css";

const element = document.getElementById("root");
if (element === null) throw new Error("The Game document has no mount element.");
const myUrl = z.url().parse(import.meta.env.VITE_SERAKKI_MY_URL);
const apiUrl = z.url().parse(import.meta.env.VITE_SERAKKI_API_URL);
void Effect.runPromise(
	mountAuthenticatedDocumentFx({
		element,
		apiUrl,
		myUrl,
		mountFx: (auth) =>
			Effect.gen(function* () {
				yield* Effect.acquireRelease(
					RendererRuntime.installFx(HostedGameLayer(apiUrl, auth.fetchFn)),
					() =>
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
			}),
	}),
);

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
