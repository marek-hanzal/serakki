import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { RootContext } from "~/application-shell/context/RootContext";
import { DownloadPlatformScript } from "~/site-download/ui/DownloadPlatformScript";
import { NavigationProgress } from "~/application-shell/ui/NavigationProgress";
import { AccountEntryErrorScript } from "~/registration/ui/AccountEntryErrorScript";

function RootDocument({ children }: { readonly children: ReactNode }) {
	return (
		<html
			lang="en"
			suppressHydrationWarning
		>
			<head>
				<AccountEntryErrorScript />
				<DownloadPlatformScript />
				<HeadContent />
			</head>
			<body>
				{children}
				<NavigationProgress />
				<Scripts />
			</body>
		</html>
	);
}

/** Public documents have no graphics or product host admission. Each product route owns those boundaries. */
export const Route = createRootRouteWithContext<RootContext>()({
	head: () => ({
		meta: [
			{
				charSet: "utf-8",
			},
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1",
			},
			// Only the landing and account entry leaves opt into indexing, including in the SPA shell.
			{
				name: "robots",
				content: "noindex",
			},
		],
		links: [
			{
				rel: "icon",
				href: `${import.meta.env.BASE_URL}media/favicon.ico`,
			},
		],
	}),
	shellComponent: RootDocument,
	component: Outlet,
	errorComponent: ({ error }) => (
		<main data-ui="ApplicationFailure">
			<h1>Serakki could not open.</h1>
			<p>{error instanceof Error ? error.message : String(error)}</p>
		</main>
	),
	notFoundComponent: () => (
		<main data-ui="PageNotFound">
			<h1>That page isn’t here.</h1>
			<a href="/">Back to Serakki</a>
		</main>
	),
});
