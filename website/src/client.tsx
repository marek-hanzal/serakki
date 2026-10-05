import { RegistryContext } from "@effect/atom-react";
import { StartClient } from "@tanstack/react-start/client";
import { Effect, Layer } from "effect";
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

const diagnostics: ApplicationDiagnostics = {
	writeApplicationLogFx: (record) =>
		Effect.sync(() => {
			if (record.level === "warning") console.warn(record);
			else if (record.level === "error" || record.level === "fatal") console.error(record);
		}),
	writeDiagnosticRecordFx: (record) =>
		Effect.sync(() => {
			if (record.level === "warning") console.warn(record);
			else if (record.level === "error" || record.level === "fatal") console.error(record);
		}),
	openDirectoryFx: Effect.die("The website has no diagnostic directory."),
	exportFx: Effect.die("The website has no native diagnostic export."),
};

// This public document owns the renderer host; the Editor iframe owns a separate host.
Effect.runSync(RendererRuntime.installFx(Layer.succeed(ApplicationDiagnostics, diagnostics)));
void RendererRuntime.runPromise(RendererRuntime.contextEffect)
	.then(() => {
		startTransition(() => {
			const root = hydrateRoot(
				document,
				<StrictMode>
					<RegistryContext.Provider value={RendererAtomRegistry}>
						<StartClient />
					</RegistryContext.Provider>
				</StrictMode>,
			);
			window.addEventListener("pagehide", (event) => {
				if (event.persisted) return;
				root.unmount();
				void RendererRuntime.dispose().finally(() => RendererAtomRegistry.dispose());
			});
		});
	})
	.catch((cause) => console.error("Website renderer failed to start.", cause));
