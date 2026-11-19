import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Effect } from "effect";
import { Canvas } from "~studio/ui/ui/Canvas";
import { AccentDataset } from "~studio/application-settings/ui/AccentDataset";
import { LauncherStartupHydrator } from "~studio/launcher/ui/LauncherStartupHydrator";
import { GraphicsUnavailablePage } from "~studio/application-shell/ui/GraphicsUnavailablePage";
import { RendererGraphicsUnavailableError } from "~studio/application-shell/error/RendererGraphicsUnavailableError";
import { RootFatalErrorView } from "~studio/application-shell/ui/RootFatalErrorView";
import type { RootContext } from "~studio/application-shell/context/RootContext";
import stylesheetUrl from "~studio/main.css?url";
import launcherStylesheetUrl from "~studio/launcher/ui/launcher.css?url";
export const Route = createFileRoute("/desktop")({
	ssr: false,
	preload: false,
	head: () => ({
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
			{
				rel: "stylesheet",
				href: launcherStylesheetUrl,
			},
		],
	}),
	beforeLoad: async ({
		context,
		abortController,
	}): Promise<{
		readonly rendererRuntime: RootContext["rendererRuntime"];
	}> =>
		createClientOnlyFn(async () => {
			return Effect.runPromise(context.desktopActivationFx, {
				signal: abortController.signal,
			});
		})(),
	component: createClientOnlyFn(() => (
		<div
			className="h-dvh min-h-0"
			data-ui="DesktopLayout"
		>
			<AccentDataset />
			<LauncherStartupHydrator />
			<Canvas>
				<Outlet />
			</Canvas>
		</div>
	)),
	errorComponent: createClientOnlyFn(({ error }) =>
		error instanceof RendererGraphicsUnavailableError ? (
			<GraphicsUnavailablePage
				onCloseFn={() => window.serakkiStudio.lifecycle.forceCloseFn()}
			/>
		) : (
			<RootFatalErrorView
				error={error}
				onCloseFn={() => window.serakkiStudio?.lifecycle.forceCloseFn()}
			/>
		),
	),
});
