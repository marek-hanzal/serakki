import { runInNewContext } from "node:vm";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AccountEntryErrorScript } from "~/registration/ui/AccountEntryErrorScript";

const runScriptFn = (url: URL) => {
	const document = {
		documentElement: {
			hidden: false,
		},
		head: {
			append: vi.fn(),
		},
		createElement: () => ({
			name: "",
			content: "",
		}),
	};
	const replaceFn = vi.fn((_destination: string) => {
		// Navigation must start only after the stale form and provider-query referrer are suppressed.
		expect(document.documentElement.hidden).toBe(true);
		expect(document.head.append).toHaveBeenCalledWith({
			name: "referrer",
			content: "no-referrer",
		});
	});
	const html = renderToStaticMarkup(<AccountEntryErrorScript />);
	const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
	if (script === undefined) throw new Error("Missing account entry script.");
	runInNewContext(script, {
		URL,
		URLSearchParams,
		document,
		location: {
			pathname: url.pathname,
			search: url.search,
			origin: url.origin,
			replace: replaceFn,
		},
	});
	return {
		document,
		replaceFn,
	};
};

it.each([
	"/login",
	"/register/",
])(
	"hands off a failed static %s entry before paint without leaking provider fields or changing the serialized return",
	(path) => {
		const url = new URL(path, "https://serakki.test");
		const serializedReturn = JSON.stringify("/my/studio/a/editor/items/list?raw=a+b%20c#notes");
		url.searchParams.set("error", "INVALID_TOKEN");
		url.searchParams.set("error_description", "provider-secret");
		url.searchParams.set("token", "one-time-secret");
		url.searchParams.set("return", serializedReturn);
		const { replaceFn } = runScriptFn(url);
		expect(replaceFn).toHaveBeenCalledOnce();
		const destination = new URL(String(replaceFn.mock.calls[0]?.[0]));
		expect(destination.origin).toBe(url.origin);
		expect(destination.pathname).toBe(`${path.replace(/[/]$/, "")}/link-expired`);
		expect([
			...destination.searchParams,
		]).toEqual([
			[
				"return",
				serializedReturn,
			],
		]);
	},
);

it("leaves neutral entries and outcome documents visible, even when a notice has an error query", () => {
	for (const path of [
		"/login?return=%2Fmy%2Fdashboard",
		"/login/link-expired?error=old",
	]) {
		const { document, replaceFn } = runScriptFn(new URL(path, "https://serakki.test"));
		expect(document.documentElement.hidden).toBe(false);
		expect(replaceFn).not.toHaveBeenCalled();
	}
});

it("drops ambiguous repeated return values instead of choosing a destination the route schema rejects", () => {
	const { replaceFn } = runScriptFn(
		new URL("https://serakki.test/register?error=&return=/my/game&return=/my/studio"),
	);
	const destination = new URL(String(replaceFn.mock.calls[0]?.[0]));
	expect(destination.href).toBe("https://serakki.test/register/link-expired");
});
