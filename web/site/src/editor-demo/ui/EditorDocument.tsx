import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { createContext, useContext } from "react";
import { Canvas } from "~/ui/ui/Canvas";
import stylesheetUrl from "../style/editor-demo.css?url";

export const EditorDemoFailureContext = createContext<
	| {
			readonly error: unknown;
			readonly reloadFn: () => void;
	  }
	| undefined
>(undefined);

export const Route = createRootRoute({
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
				title: "Serakki Editor playground",
			},
		],
		links: [
			{
				rel: "icon",
				href: "/media/favicon.ico",
			},
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
		],
	}),
	shellComponent: EditorDocument,
	component: EditorPage,
	pendingComponent: EditorPending,
});
export function EditorPending() {
	return <div>Opening the Editor…</div>;
}
function EditorPage() {
	const failure = useContext(EditorDemoFailureContext);
	if (failure !== undefined)
		return (
			<main data-ui="EditorDemoFailure">
				<p>The workshop couldn’t open. Reload to try again.</p>
				<button
					type="button"
					onClick={failure.reloadFn}
				>
					Reload
				</button>
			</main>
		);
	return (
		<Canvas>
			<Outlet />
		</Canvas>
	);
}
function EditorDocument({ children }: { readonly children: ReactNode }) {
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
