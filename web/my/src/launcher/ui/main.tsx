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
import "../style/my.css";

const element = document.getElementById("root");
if (element === null) throw new Error("The My document has no mount element.");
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
Effect.runSync(RendererRuntime.installFx(MyBackendLayer));
const router = createRouter({
	routeTree: createRootRoute({
		component: My,
	}),
	history: createHashHistory(),
});
let closed = false;
const root = createRoot(element);
window.addEventListener("pagehide", (event) => {
	if (event.persisted) return;
	closed = true;
	root.unmount();
	void RendererRuntime.dispose().finally(() => RendererAtomRegistry.dispose());
});

void Effect.runPromise(
	bootstrapTranslationFx({
		readPreferredLanguagesFn: async () => [
			...navigator.languages,
		],
	}),
)
	.then(({ translator }) => {
		if (closed) return;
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
	})
	.catch((cause) => {
		console.error("My failed to start.", cause);
		if (!closed) element.textContent = "Serakki couldn’t open. Reload to try again.";
	});

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
