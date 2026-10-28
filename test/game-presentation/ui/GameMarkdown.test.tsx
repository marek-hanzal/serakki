// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { GameEngineContext } from "~/game-presentation/context/GameEngineContext";
import { GameMarkdown } from "~/game-presentation/ui/GameMarkdown";
import { makeResource } from "~test/installed-game/service/GameEngineResourceFx.test/fixture";

it("resolves Markdown images only through the exact Game's matching visual resources", () => {
	const getResourceUrlFn = vi.fn((uid: string) => `/media/${encodeURIComponent(uid)}.avif`);
	const game = {
		...makeResource({
			packageId: "markdown-game",
		}).game,
		resources: [
			{
				uid: "portrait exact",
				type: "artwork" as const,
			},
			{
				uid: "map",
				type: "image" as const,
			},
			{
				uid: "track",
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
					"![Portrait](artwork:portrait%20exact)",
					"![Map][map]\n\n[map]: image:map",
					"![Missing map](image:missing)",
					"![Wrong type](image:track)",
					"`![Code](image:map)` [Link](image:map)",
				].join("\n\n")}
			</GameMarkdown>
		</GameEngineContext>,
	);
	expect(
		Array.from(host.querySelectorAll('[data-ui="MarkdownResourceImage"]')).map((image) =>
			image.getAttribute("src"),
		),
	).toEqual([
		"/media/portrait%20exact.avif",
		"/media/map.avif",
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
		"portrait exact",
		"map",
	]);
	expect(host.querySelector("code")?.textContent).toBe("![Code](image:map)");
	expect(host.querySelector("a")?.getAttribute("href")).toBe("");
});
