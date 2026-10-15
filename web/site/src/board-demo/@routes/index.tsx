import { createFileRoute } from "@tanstack/react-router";
import { websiteBoardSlots } from "../../playground/fn/readWebsiteTemplateFn";
import { NativeBoard } from "../ui/NativeBoard";
export const Route = createFileRoute("/")({
	ssr: false,
	validateSearch: (search) => ({
		board: websiteBoardSlots.find((slot) => slot === search.board) ?? "home-01",
	}),
	component: BoardPage,
});

function BoardPage() {
	const { board } = Route.useSearch({
		select: (search) => ({
			board:
				websiteBoardSlots.find((slot) => "board" in search && slot === search.board) ??
				"home-01",
		}),
	});
	return <NativeBoard demo={board} />;
}
