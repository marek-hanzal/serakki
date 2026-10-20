import { Exit, Option } from "effect";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { serakkiRouteAdmissionFx } from "~/my/fx/serakkiRouteAdmissionFx";

const MyGameWelcome = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyGameWelcome").then((module) => ({
			default: module.MyGameWelcome,
		})),
	),
);

export const Route = createFileRoute("/my/serakki/claim/welcome")({
	preload: false,
	head: () => ({
		meta: [
			{
				title: "Welcome — Serakki",
			},
		],
	}),
	beforeLoad: (input) =>
		createClientOnlyFn(async () => {
			const exit = await input.context.rendererRuntime.runPromiseExit(
				serakkiRouteAdmissionFx,
				{
					signal: input.abortController.signal,
				},
			);
			if (Exit.isFailure(exit)) throw exit.cause;
			if (Option.isNone(exit.value))
				throw redirect({
					to: "/my/serakki/claim",
					replace: true,
				});
			return exit.value.value;
		})(),
	component: createClientOnlyFn(() => <MyGameWelcome edition="serakki" />),
});
