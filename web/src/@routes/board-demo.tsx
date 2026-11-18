import { createClientOnlyFn } from "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import { activateWebsiteDocumentFx } from "~web/website-runtime/fx/activateWebsiteDocumentFx";
import { websiteBoardSlots } from "~web/site-playground/constant/websiteBoardSlots";
import { lazy } from "react";
const NativeBoard = lazy(
	createClientOnlyFn(() =>
		import("~web/board-demo/ui/NativeBoard").then((module) => ({
			default: module.NativeBoard,
		})),
	),
);
import stylesheetUrl from "~web/board-demo/style/board-demo.css?url";
export const Route = createFileRoute("/board-demo")({
	ssr: false,
	preload: false,
	head: () => ({
		meta: [
			{
				name: "robots",
				content: "noindex",
			},
		],
		links: [
			{
				rel: "stylesheet",
				href: stylesheetUrl,
			},
		],
	}),
	beforeLoad: createClientOnlyFn(() => Effect.runSync(activateWebsiteDocumentFx)),
	validateSearch: (search) => ({
		board: websiteBoardSlots.find((slot) => slot === search.board) ?? "home-01",
		clockPreview:
			import.meta.env.DEV && (search.clockPreview === true || search.clockPreview === "true"),
	}),
	component: createClientOnlyFn(() => (
		<NativeBoard
			demo={Route.useSearch().board}
			clockPreview={Route.useSearch().clockPreview}
		/>
	)),
});
