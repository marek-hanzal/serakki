import { createFileRoute } from "@tanstack/react-router";
import { EditorPending } from "../ui/EditorDocument";
export const Route = createFileRoute("/")({
	ssr: false,
	component: EditorPending,
});
