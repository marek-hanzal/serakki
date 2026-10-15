import { createFileRoute, useRouter } from "@tanstack/react-router";
import { SessionReplacedView } from "~/application-shell/ui/SessionReplacedView";

export const Route = createFileRoute("/session-replaced")({
	component: SessionReplacedPage,
});

function SessionReplacedPage() {
	const router = useRouter();
	return (
		<SessionReplacedView
			onContinueFn={() =>
				void router.navigate({
					to: "/",
					reloadDocument: true,
				})
			}
		/>
	);
}
