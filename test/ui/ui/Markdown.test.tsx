import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { Markdown } from "~/ui/ui/Markdown";

it("renders a GFM pipe table as rows and cells instead of plain text", () => {
	const html = renderToStaticMarkup(
		createElement(Markdown, {
			children: "| Space | Purpose |\n| --- | --- |\n| 0 | Town |\n| 1 | Garden |",
		}),
	);

	expect(html).toContain("<table");
	expect(html).toContain("<th");
	expect(html).toContain("<td");
	expect(html).toContain("Town");
	expect(html).not.toContain("| --- | --- |");
});
