import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { SiteShell } from "../site-shell/ui/SiteShell";
import stylesheetUrl from "../ui/style/site.css?url";
import { DownloadPlatformScript } from "../download/ui/DownloadPlatformScript";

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
				name: "theme-color",
				content: "#1c1223",
			},
		],
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
			{
				rel: "icon",
				href: "/media/favicon.ico",
				sizes: "16x16 32x32 48x48",
			},
			{
				rel: "icon",
				href: "/media/icon-32.png",
				type: "image/png",
				sizes: "32x32",
			},
			{
				rel: "icon",
				href: "/media/icon-16.png",
				type: "image/png",
				sizes: "16x16",
			},
			{
				rel: "apple-touch-icon",
				href: "/media/icon-180.png",
				sizes: "180x180",
			},
			{
				rel: "manifest",
				href: "/site.webmanifest",
			},
		],
	}),
	shellComponent: RootDocument,
	component: RootPage,
	notFoundComponent: NotFoundPage,
});

function RootDocument({ children }: { readonly children: React.ReactNode }) {
	return (
		<html
			lang="en"
			suppressHydrationWarning
		>
			<head>
				<DownloadPlatformScript />
				<HeadContent />
			</head>
			<body>
				{children}
				<Scripts />
			</body>
		</html>
	);
}

function RootPage() {
	return (
		<SiteShell>
			<Outlet />
		</SiteShell>
	);
}

function NotFoundPage() {
	return (
		<section className="wrap section">
			<h1>That page isn’t here.</h1>
			<p className="mt-8">
				<a
					className="button"
					href="/"
				>
					Back to Serakki
				</a>
			</p>
		</section>
	);
}
