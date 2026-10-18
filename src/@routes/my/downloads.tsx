import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { MyCatalog } from "~/my/service/MyCatalog";
import { MyDocument } from "~/my/ui/MyDocument";

const MyDownloads = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyDownloads").then((module) => ({
			default: module.MyDownloads,
		})),
	),
);

export const Route = createFileRoute("/my/downloads")({
	head: () => ({
		meta: [
			{
				title: "Downloads — Serakki Hub",
			},
		],
	}),
	component: createClientOnlyFn(DownloadsPage),
});

function DownloadsPage() {
	return (
		<MyDocument>
			<MyDownloads catalog={RendererRuntime.runSync(MyCatalog)} />
		</MyDocument>
	);
}
