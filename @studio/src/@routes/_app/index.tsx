import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import * as Atom from "effect/reactivity/Atom";

import { LauncherSplashCompletedAtom } from "~/launcher/atom/LauncherSplashCompletedAtom";
import { StartupSplash } from "~/launcher/ui/StartupSplash";

export const Route = createFileRoute("/_app/")({
	beforeLoad: ({ context }) => {
		if (context.rendererRuntime.runSync(Atom.get(LauncherSplashCompletedAtom))) {
			throw redirect({
				to: "/main-menu",
			});
		}
	},
	component: createClientOnlyFn(() => <StartupSplash />),
});
