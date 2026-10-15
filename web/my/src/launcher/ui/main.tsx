import { RegistryContext } from "@effect/atom-react";
import {
	CatchBoundary,
	createHashHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { createRoot } from "react-dom/client";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { LauncherStartupConfigAtom } from "~/launcher/atom/LauncherStartupConfigAtom";
import { defaultSoundSettings } from "~/application-settings/type/SoundSettings";
import { bootstrapTranslationFx } from "~/translation/fx/bootstrapTranslationFx";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { Canvas } from "~/ui/ui/Canvas";
import fallbackHeroUrl from "../../../../../public/hero.png?url";
import { MyBackendLayer } from "../layer/MyBackendLayer";
import { My } from "./My";
import { mountAuthenticatedDocumentFx } from "~/authentication/fx/mountAuthenticatedDocumentFx";
import "../style/my.css";

const element = document.getElementById("root");
if (element === null) throw new Error("The My document has no mount element.");
void Effect.runPromise(
	mountAuthenticatedDocumentFx({
		element,
		apiUrl: import.meta.env.VITE_SERAKKI_API_URL,
		myUrl: import.meta.env.VITE_SERAKKI_MY_URL,
		mountFx: (auth) =>
			Effect.gen(function* () {
				const bootstrapFx = Effect.succeed({
					accent: "rose" as const,
					defaultPackageId: null,
					cheatsAvailable: false,
					sound: defaultSoundSettings,
				});
				RendererAtomRegistry.set(LauncherStartupConfigAtom, {
					heroUrl: fallbackHeroUrl,
					bootstrapFx,
				});
				yield* Effect.acquireRelease(
					RendererRuntime.installFx(MyBackendLayer(auth.fetchFn)),
					() =>
						RendererRuntime.disposeEffect.pipe(
							Effect.ensuring(Effect.sync(() => RendererAtomRegistry.dispose())),
						),
				);
				const history = yield* Effect.acquireRelease(
					Effect.sync(() => createHashHistory()),
					(history) => Effect.sync(() => history.destroy()),
				);
				const router = createRouter({
					routeTree: createRootRoute({
						component: () => <My signOutFx={auth.signOutFx} />,
					}),
					history,
				});
				const root = yield* Effect.acquireRelease(
					Effect.sync(() => createRoot(element)),
					(root) => Effect.sync(() => root.unmount()),
				);
				const { translator } = yield* bootstrapTranslationFx({
					readPreferredLanguagesFn: async () => [
						...navigator.languages,
					],
				});
				root.render(
					<RegistryContext.Provider value={RendererAtomRegistry}>
						<TranslationContext.Provider value={translator}>
							<Canvas>
								<CatchBoundary
									getResetKey={() => "my"}
									errorComponent={() => (
										<div className="grid size-full place-items-center">
											<div className="text-center">
												<p>Serakki couldn’t open.</p>
												<button
													className="mt-4 cursor-pointer text-accent"
													type="button"
													onClick={() => window.location.reload()}
												>
													Reload
												</button>
											</div>
										</div>
									)}
									onCatch={(cause) => console.error("My failed.", cause)}
								>
									<RouterProvider router={router} />
								</CatchBoundary>
							</Canvas>
						</TranslationContext.Provider>
					</RegistryContext.Provider>,
				);
			}),
	}),
);

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
