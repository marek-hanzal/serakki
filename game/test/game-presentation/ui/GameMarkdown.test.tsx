// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { GameEngineContext } from "~/game-presentation/context/GameEngineContext";
import { GameMarkdown } from "~/game-presentation/ui/GameMarkdown";
import { makeResource } from "~test/installed-game/service/GameEngineResourceFx.test/fixture";

it("resolves Markdown images only through the exact Game's matching visual resources", () => {
	const getResourceUrlFn = vi.fn(
		(uid: number) => `/media/${encodeURIComponent(String(uid))}.avif`,
	);
	const game = {
		...makeResource({
			packageId: "markdown-game",
		}).game,
		resources: [
			{
				uid: 6101,
				type: "artwork" as const,
			},
			{
				uid: 6102,
				type: "image" as const,
			},
			{
				uid: 6103,
				type: "music" as const,
			},
		],
		getResourceUrlFn,
	};
	const host = document.createElement("div");
	host.innerHTML = renderToStaticMarkup(
		<GameEngineContext value={game}>
			<GameMarkdown>
				{[
					"![Portrait](artwork:6101)",
					"![Map][map]\n\n[map]: image:6102",
					"![Missing map](image:999991)",
					"![Wrong type](image:6103)",
					"`![Code](image:6102)` [Link](image:6102)",
				].join("\n\n")}
			</GameMarkdown>
		</GameEngineContext>,
	);
	expect(
		Array.from(host.querySelectorAll('[data-ui="MarkdownResourceImage"]')).map((image) =>
			image.getAttribute("src"),
		),
	).toEqual([
		"/media/6101.avif",
		"/media/6102.avif",
	]);
	expect(
		Array.from(host.querySelectorAll('[data-ui="MissingMarkdownResource"]')).map(
			(fallback) => fallback.textContent,
		),
	).toEqual([
		"Missing map",
		"Wrong type",
	]);
	expect(getResourceUrlFn.mock.calls.map(([uid]) => uid)).toEqual([
		6101,
		6102,
	]);
	expect(host.querySelector("code")?.textContent).toBe("![Code](image:6102)");
	expect(host.querySelector("a")?.getAttribute("href")).toBe("");
});
