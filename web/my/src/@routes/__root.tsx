import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";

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
				name: "theme-color",
				content: "#1c1223",
			},
		],
	}),
	shellComponent: MyDocumentShell,
	component: Outlet,
	notFoundComponent: () => (
		<p>
			This page is not here. <Link to="/">Enter My Serakki</Link>
		</p>
	),
});

function MyDocumentShell({ children }: { readonly children: React.ReactNode }) {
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
