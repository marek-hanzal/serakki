// @vitest-environment jsdom

import { act } from "react";
import { expect, it } from "vitest";
import { createFixtureFn } from "~test/studio-entry/ui/StudioSearchDraft.test/fixture";

it("keeps a pending Item query through a view change and rejects cleared input", async () => {
	const f = await createFixtureFn("items", "studio-demo");
	const changes: string[] = [];
	const stopFn = f.history.subscribe(({ location }) => changes.push(location.href));
	await f.typeFn("w");
	await f.advanceFn(100);
	await f.typeFn("wood");
	expect(f.inputFn().value).toBe("wood");
	expect(f.queryFn()).toBe("initial");
	await act(async () =>
		f.container.querySelector<HTMLButtonElement>('[data-ui="TestFilter"]')!.click(),
	);
	expect(f.queryFn()).toBe("initial");
	expect(f.inputFn().value).toBe("wood");
	await f.advanceFn(249);
	expect(f.queryFn()).toBe("initial");
	await f.advanceFn(1);
	expect(f.queryFn()).toBe("wood");
	expect(f.container.querySelector("output")?.textContent).toBe("wood");
	expect(new URLSearchParams(f.history.location.search).get("view")).toBe("with-note");
	expect(
		changes.filter((href) => new URLSearchParams(href.split("?")[1]).get("query") === "wood"),
	).toHaveLength(1);
	expect(f.history.length).toBe(1);
	await f.typeFn("unfinished");
	await f.advanceFn(100);
	await act(async () =>
		f.container.querySelector<HTMLButtonElement>('button[title="Clear search"]')!.click(),
	);
	expect(f.inputFn().value).toBe("");
	expect(f.queryFn()).toBe("");
	expect(f.container.querySelector("output")?.textContent).toBe("");
	await f.advanceFn(500);
	expect(f.queryFn()).toBe("");
	stopFn();
});
