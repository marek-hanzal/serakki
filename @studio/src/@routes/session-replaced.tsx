import { createFileRoute, useRouter } from "@tanstack/react-router";
import stylesheetUrl from "~studio/main.css?url";
import { SessionReplacedView } from "~studio/application-shell/ui/SessionReplacedView";

export const Route = createFileRoute("/session-replaced")({
	head: () => ({
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
		],
	}),
	component: SessionReplacedPage,
});

function SessionReplacedPage() {
	const router = useRouter();
	return (
		<SessionReplacedView
			onContinueFn={() =>
				void router.navigate({
					to: "/desktop",
					reloadDocument: true,
				})
			}
		/>
	);
}
