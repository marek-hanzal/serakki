import { Exit, Option } from "effect";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { miniRouteAdmissionFx } from "~/my/fx/miniRouteAdmissionFx";

const MyGameWelcome = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyGameWelcome").then((module) => ({
			default: module.MyGameWelcome,
		})),
	),
);

export const Route = createFileRoute("/my/mini/claim/welcome")({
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
	component: createClientOnlyFn(() => <MyGameWelcome edition="mini" />),
});
