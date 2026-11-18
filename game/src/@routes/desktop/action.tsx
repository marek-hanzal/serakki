import { createFileRoute, Outlet } from "@tanstack/react-router";
import { GameLanguageProvider } from "~/game-language/ui/GameLanguageProvider";

export const Route = createFileRoute("/desktop/action")({
	component: () => (
		<GameLanguageProvider>
			<Outlet />
		</GameLanguageProvider>
	),
});
