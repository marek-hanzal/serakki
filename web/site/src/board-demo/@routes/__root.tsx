import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import stylesheetUrl from "../style/board-demo.css?url";
export const Route = createRootRoute({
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
				title: "Serakki playable Board",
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
	shellComponent: BoardDocument,
	component: Outlet,
});
function BoardDocument({ children }: { readonly children: React.ReactNode }) {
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
