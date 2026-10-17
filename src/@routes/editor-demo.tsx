import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Effect } from "effect";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { translator } from "~/translation/service/translator";
import { Canvas } from "~/ui/ui/Canvas";
import type { RootContext } from "~/application-shell/context/RootContext";
import stylesheetUrl from "~/editor-demo/style/editor-demo.css?url";
export const Route = createFileRoute("/editor-demo")({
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
			return Effect.runPromise(context.editorDemoActivationFx, {
				signal: abortController.signal,
			});
		})(),
	component: createClientOnlyFn(() => (
		<TranslationContext.Provider value={translator}>
			<Canvas>
				<Outlet />
			</Canvas>
		</TranslationContext.Provider>
	)),
});
