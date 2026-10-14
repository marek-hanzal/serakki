import { createFileRoute } from "@tanstack/react-router";
import { SessionReplacedView } from "~/application-shell/ui/SessionReplacedView";

export const Route = createFileRoute("/session-replaced")({
	component: () => <SessionReplacedView />,
});
