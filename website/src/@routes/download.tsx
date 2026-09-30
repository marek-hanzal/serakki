import { createFileRoute } from "@tanstack/react-router";
import { Downloads } from "../download/ui/Downloads";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/download")({
	head: () =>
		readPageHeadFn(
			"/download/",
			"Download — Serakki",
			"Download Serakki for Mac, Windows, and Linux. The offline game and Editor are included, free during the early playtest.",
		),
	component: DownloadPage,
});

function DownloadPage() {
	return (
		<div className="paper section">
			<Downloads heading="h1" />
		</div>
	);
}
