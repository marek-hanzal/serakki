import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import stylesheetUrl from "~/main.css?url";
import { FailureScreen } from "~/primitive/ui/FailureScreen";
import type { RootContext } from "~/application-shell/context/RootContext";
import type { StudioDemoActivation } from "~web/studio-demo/type/StudioDemoActivation";
import { NavigationProgress } from "~studio/application-shell/ui/NavigationProgress";

function RootDocument({ children }: { readonly children: ReactNode }) {
	return (
		<html
			lang="en"
			suppressHydrationWarning
		>
			<head>
				<HeadContent />
			</head>
			<body>
				{children}
				<NavigationProgress scope="document" />
				<Scripts />
			</body>
		</html>
	);
}

/** Public documents have no graphics or product host admission. Each product route owns those boundaries. */
export const Route = createRootRouteWithContext<RootContext<StudioDemoActivation>>()({
	head: () => ({
		meta: [
			{
				charSet: "utf-8",
			},
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1",
			},
			// Public documents opt into indexing explicitly, including in the SPA shell.
			{
				name: "robots",
				content: "noindex",
			},
		],
		links: [
			{
				rel: "icon",
				href: `${import.meta.env.BASE_URL}media/favicon.png`,
			},
		],
	}),
	shellComponent: RootDocument,
	component: Outlet,
	errorComponent: () => (
		<>
			<link
				rel="stylesheet"
				href={stylesheetUrl}
			/>
			<FailureScreen
				dataUi="ApplicationFailure"
				viewport
				title="Serakki could not open"
				description="Something went wrong while opening this page. Reload Serakki to try again."
			/>
		</>
	),
	notFoundComponent: () => (
		<main data-ui="PageNotFound">
			<h1>That page isn’t here.</h1>
			<a href="/">Back to Serakki</a>
		</main>
	),
});
