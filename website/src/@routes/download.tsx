import { createFileRoute } from "@tanstack/react-router";
import { Downloads } from "../download/ui/Downloads";
import { readPageHeadFn } from "../site-head/fn/readPageHeadFn";

export const Route = createFileRoute("/download")({
	head: () =>
		readPageHeadFn(
			"/download/",
			"Download — Serakki",
			"Serakki Mini is a free standalone player for Mac, Windows and Linux. Explore a compact Serakki experience and play community games for free.",
		),
	component: DownloadPage,
});

function DownloadPage() {
	return <Downloads />;
}
