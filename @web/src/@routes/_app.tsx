import { createFileRoute, Outlet } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { Canvas } from "~/primitive/ui/Canvas";
import type { RootContext } from "~web/application-shell/context/RootContext";
import stylesheetUrl from "~web/studio-demo/style/studio-demo.css?url";

/**
 * Browser Studio host. Its pathless ID matches Studio's own `_app` layout so Studio's route files mount
 * here unchanged; one document activation admits the memory project before they run.
 */
export const Route = createFileRoute("/_app")({
	ssr: false,
	preload: false,
	head: () => ({
		meta: [
			{
				name: "robots",
				content: "noindex",
			},
		],
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
		],
	}),
	beforeLoad: async ({
		context,
		abortController,
	}): Promise<{
		readonly demoProjectId: string;
		readonly rendererRuntime: RootContext["rendererRuntime"];
	}> =>
		createClientOnlyFn(async () => {
			return Effect.runPromise(context.studioDemoActivationFx, {
				signal: abortController.signal,
			});
		})(),
	component: createClientOnlyFn(() => (
		<Canvas>
			<Outlet />
		</Canvas>
	)),
});
