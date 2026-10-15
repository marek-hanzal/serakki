import { createFileRoute } from "@tanstack/react-router";
import { MyDocument } from "../launcher/ui/MyDocument";
import stylesheetUrl from "../launcher/style/my.css?url";

export const Route = createFileRoute("/_dashboard")({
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
