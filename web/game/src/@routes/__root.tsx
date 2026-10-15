import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { GameSearchSchema } from "../game-entry/schema/GameSearchSchema";
import { GameDocumentAdmission } from "../game-entry/ui/GameDocumentAdmission";
import stylesheetUrl from "../game-entry/style/main.css?url";

export const Route = createRootRoute({
	ssr: false,
	validateSearch: GameSearchSchema,
	head: () => ({
		meta: [
			{
				charSet: "utf-8",
			},
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1",
			},
		],
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
		],
	}),
	shellComponent: GameDocument,
	component: GameDocumentAdmission,
	pendingComponent: () => <main data-ui="HostedGameLoading">Opening Serakki…</main>,
});

function GameDocument({ children }: { readonly children: ReactNode }) {
	return (
		<html
			lang="en"
			data-accent="rose"
		>
			<head>
				<title>Serakki Game</title>
				<HeadContent />
			</head>
			<body>
				{children}
				<Scripts />
			</body>
		</html>
	);
}
