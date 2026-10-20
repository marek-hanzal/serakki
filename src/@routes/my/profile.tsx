import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { readMyGameAccessFx } from "~/my/fx/readMyGameAccessFx";

const MyProfile = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyProfile").then((module) => ({
			default: module.MyProfile,
		})),
	),
);

export const Route = createFileRoute("/my/profile")({
	preload: false,
	head: () => ({
		meta: [
			{
				title: "Profile — Serakki Hub",
			},
		],
	}),
	loader: ({ context, abortController }) =>
		createClientOnlyFn(() =>
			context.rendererRuntime.runPromise(readMyGameAccessFx, {
				signal: abortController.signal,
			}),
		)(),
	component: createClientOnlyFn(ProfilePage),
});

function ProfilePage() {
	const { hasMini, hasSerakki } = Route.useLoaderData();
	return (
		<MyProfile
			hasMini={hasMini}
			hasSerakki={hasSerakki}
		/>
	);
}
