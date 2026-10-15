import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { RootContext } from "~/application-shell/context/RootContext";
import { Canvas } from "~/ui/ui/Canvas";
import stylesheetUrl from "../style/studio.css?url";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";

export const Route = createRootRouteWithContext<Partial<RootContext>>()({
	ssr: false,
	head: () => ({
		meta: [
			{
				charSet: "utf-8",
			},
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1",
			},
			{
				name: "robots",
				content: "noindex",
			},
			{
				title: "Serakki Studio",
			},
		],
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
		],
	}),
	shellComponent: StudioDocument,
	component: () => (
		<Canvas>
			<Outlet />
		</Canvas>
	),
	pendingComponent: StudioPending,
	errorComponent: ({ error }) => <StudioFailure error={error} />,
	notFoundComponent: () => (
		<StudioFailure error={new Error("This Studio page does not exist.")} />
	),
});

export function StudioPending() {
	return (
		<main data-ui="StudioStatus">
			<h1>Serakki Studio</h1>
			<p>Opening your project…</p>
		</main>
	);
}

export function StudioFailure({ error }: { readonly error: unknown }) {
	const myHref = new URL(
		HostedAccountRouter.buildLocation({
			to: "/",
		}).href,
		import.meta.env.VITE_SERAKKI_MY_URL,
	).href;
	return (
		<main data-ui="StudioStatus">
			<h1>Serakki Studio could not open</h1>
			<p>{error instanceof Error ? error.message : "Reload to try again."}</p>
			<a href={myHref}>Back to My</a>
		</main>
	);
}

function StudioDocument({ children }: { readonly children: ReactNode }) {
	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body>
				{children}
				<Scripts />
			</body>
		</html>
	);
}
