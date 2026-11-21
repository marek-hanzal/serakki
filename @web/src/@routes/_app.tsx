import { createFileRoute, Outlet } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { Canvas } from "~/primitive/ui/Canvas";
import stylesheetUrl from "~web/studio-demo/style/studio-demo.css?url";
import type { StudioDemoActivation } from "~web/studio-demo/type/StudioDemoActivation";

/**
 * Browser Studio host. Its pathless ID matches Studio's own `_app` layout so Studio's route files mount
 * here unchanged; one document activation admits the memory project before they run.
 */
export const Route = createFileRoute("/_app")({
	ssr: false,
	preload: false,
	head: () => ({
		meta: [
			// Embedded demo document: the landing page frames it, so it stays out of search results.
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
	beforeLoad: async ({ context, abortController }): Promise<StudioDemoActivation> =>
		createClientOnlyFn(async () => {
			return Effect.runPromise(context.documentActivationFx, {
				signal: abortController.signal,
			});
		})(),
	component: createClientOnlyFn(() => (
		<Canvas>
			<Outlet />
		</Canvas>
	)),
});
