import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Effect } from "effect";
import { Canvas } from "~/ui/ui/Canvas";
import { AccentDataset } from "~/application-settings/ui/AccentDataset";
import { LauncherStartupHydrator } from "~/launcher/ui/LauncherStartupHydrator";
import { LauncherAudio } from "~/launcher/ui/LauncherAudio";
import { GraphicsUnavailablePage } from "~/application-shell/ui/GraphicsUnavailablePage";
import { RendererGraphicsUnavailableError } from "~/application-shell/error/RendererGraphicsUnavailableError";
import { RootFatalErrorView } from "~/application-shell/ui/RootFatalErrorView";
import type { RootContext } from "~/application-shell/context/RootContext";
import stylesheetUrl from "~/main.css?url";
import launcherStylesheetUrl from "~/launcher/ui/launcher.css?url";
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
			<LauncherAudio />
			<Canvas>
				<Outlet />
			</Canvas>
		</div>
	)),
	errorComponent: createClientOnlyFn(({ error }) =>
		error instanceof RendererGraphicsUnavailableError ? (
			<GraphicsUnavailablePage onCloseFn={() => window.serakki.lifecycle.forceCloseFn()} />
		) : (
			<RootFatalErrorView
				error={error}
				onCloseFn={() => window.serakki?.lifecycle.forceCloseFn()}
			/>
		),
	),
});
