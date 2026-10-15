import { createFileRoute } from "@tanstack/react-router";
import { StudioPending } from "../studio-entry/ui/StudioDocument";

// Only the build-time SPA mask uses this inert route; browser routes come from canonical Editor definitions.
export const Route = createFileRoute("/_shell")({
	ssr: false,
	component: StudioPending,
});
