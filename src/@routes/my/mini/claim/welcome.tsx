import { Exit, Option } from "effect";
import { createFileRoute, lazyRouteComponent, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { miniRouteAdmissionFx } from "~/my/fx/miniRouteAdmissionFx";

export const Route = createFileRoute("/my/mini/claim/welcome")({
	codeSplitGroupings: [],
	preload: false,
	head: () => ({
		meta: [
			{
				title: "Welcome — Serakki Mini",
			},
		],
	}),
	beforeLoad: (input) =>
		createClientOnlyFn(async () => {
			const exit = await input.context.rendererRuntime.runPromiseExit(miniRouteAdmissionFx, {
				signal: input.abortController.signal,
			});
			if (Exit.isFailure(exit)) throw exit.cause;
			if (Option.isNone(exit.value))
				throw redirect({
					to: "/my/mini/claim",
					replace: true,
				});
			return exit.value.value;
		})(),
	component: lazyRouteComponent(
		createClientOnlyFn(async () => {
			const { MyGameWelcome } = await import("~/my/ui/MyGameWelcome");
			return {
				default: () => <MyGameWelcome edition="mini" />,
			};
		}),
	),
});
