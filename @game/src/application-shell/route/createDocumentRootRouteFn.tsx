import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { RootContext } from "~/application-shell/context/RootContext";
import { FailureScreen } from "~/primitive/ui/FailureScreen";

export namespace createDocumentRootRouteFn {
	export interface Props {
		/** Icon path below the application's `BASE_URL`. */
		readonly favicon: string;
		/** Application stylesheet the root failure screen links itself, since no route head may have linked it yet. */
		readonly failureStylesheetUrl: string;
		/** Document-wide navigation progress after the routed content; the Game document has none. */
		readonly navigationProgress?: ReactNode;
	}
}

/**
 * Creates the root route of a Game, Studio or Web document around that document's own `RootContext`.
 * Public documents have no graphics or product host admission. Each product route owns those boundaries.
 */
export const createDocumentRootRouteFn = <
	Activation extends RootContext.Activation = RootContext.Activation,
>(
	props: createDocumentRootRouteFn.Props,
) => {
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
					{props.navigationProgress}
					<Scripts />
				</body>
			</html>
		);
	}

	return createRootRouteWithContext<RootContext<Activation>>()({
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
					href: `${import.meta.env.BASE_URL}${props.favicon}`,
				},
			],
		}),
		shellComponent: RootDocument,
		component: Outlet,
		errorComponent: () => (
			<>
				<link
					rel="stylesheet"
					href={props.failureStylesheetUrl}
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
};
