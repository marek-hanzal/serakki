import { createFileRoute } from "@tanstack/react-router";
import { MyDocument } from "~/my/ui/MyDocument";
import stylesheetUrl from "~/my/style/my.css?url";

export const Route = createFileRoute("/my/dashboard")({
	head: () => ({
		meta: [
			{
				title: "Serakki My",
			},
		],
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
		],
	}),
	component: MyDocument,
});
