import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { lazy } from "react";
import { MyCatalog } from "~/my/service/MyCatalog";

const MyMiniWelcome = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyMiniWelcome").then((module) => ({
			default: module.MyMiniWelcome,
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
	beforeLoad: ({ context, abortController }) =>
		createClientOnlyFn(async () => {
			const grants = await context.rendererRuntime.runPromise(
				Effect.flatMap(MyCatalog, (catalog) => catalog.readEntitlementsFx),
				{
					signal: abortController.signal,
				},
			);
			if (!grants.some(({ feature }) => feature === "mini"))
				throw redirect({
					to: "/my/mini/claim",
					replace: true,
				});
		})(),
	component: createClientOnlyFn(() => <MyMiniWelcome />),
});
