// @vitest-environment jsdom
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { act } from "react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { expect, it } from "vitest";
import { readMarkdownHtmlFx } from "~/application-build/fx/readMarkdownHtmlFx";
import { LegalDocument } from "~/legal-document/ui/LegalDocument";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("hydrates compiled Markdown with exact links and heading identity without admitting HTML or executable URLs", async () => {
	const directory = await mkdtemp(join(tmpdir(), "serakki-legal-html-"));
	const file = join(directory, "document.md");
	const link = "https://example.test/terms?first=one&second=%22two%22#details";
	const container = document.createElement("div");
	document.body.append(container);
	let root: Root | undefined;
	try {
		await writeFile(
			file,
			`# Legal **document**

Version: 2026-10-17

Preamble with a [safe link](${link}).

<script>alert("embedded")</script>

## Rules & duties

Section with a [return link](#rules-duties), an [unsafe link](javascript:alert%281%29) and **emphasis**.

<img src="x" onerror="alert(1)">
`,
		);
		const html = await Effect.runPromise(readMarkdownHtmlFx(file));
		const props = {
			html,
			source: "document.md",
			footer: <a href="mailto:legal@example.test">Contact</a>,
		};
		container.innerHTML = renderToString(<LegalDocument {...props} />);
		const heading = container.querySelector("h2");
		expect(container.querySelector("h1")?.id).toBe("legal-document");
		expect(heading?.id).toBe("rules-duties");
		expect(container.querySelector(`a[href="#${heading?.id}"]`)).not.toBeNull();
		expect(container.querySelector("script, img, [onerror]")).toBeNull();
		const links = Array.from(container.querySelectorAll("a"), (anchor) =>
			anchor.getAttribute("href"),
		);
		expect(links).toContain(link);
		expect(links.some((href) => /^(?:javascript|data|vbscript):/i.test(href ?? ""))).toBe(
			false,
		);
		expect(container.querySelector("a[download]")?.getAttribute("href")).toBe(
			"/legal/document.md",
		);
		const markup = container.innerHTML;
		const recoveries: unknown[] = [];
		await act(async () => {
			root = hydrateRoot(container, <LegalDocument {...props} />, {
				onRecoverableError: (cause) => recoveries.push(cause),
			});
		});
		expect(recoveries).toEqual([]);
		expect(container.innerHTML).toBe(markup);
		expect(container.querySelector("h2")).toBe(heading);
	} finally {
		await act(async () => root?.unmount());
		container.remove();
		await rm(directory, {
			recursive: true,
			force: true,
		});
	}
});
