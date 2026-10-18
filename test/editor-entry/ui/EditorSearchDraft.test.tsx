// @vitest-environment jsdom

import { act } from "react";
import { expect, it } from "vitest";
import { createFixtureFn } from "./EditorSearchDraft.test/fixture";

it.each([
	{
		family: "images",
		host: "my",
	},
	{
		family: "artwork",
		host: "desktop",
	},
	{
		family: "items",
		host: "editor-demo",
	},
] as const)(
	"publishes $host $family input and filtering together after one debounce and preserves filter/view changes",
	async ({ family, host }) => {
		const f = await createFixtureFn(family, host);
		const changes: string[] = [];
		const stopFn = f.history.subscribe(({ location }) => changes.push(location.href));
		expect(f.inputFn().value).toBe("initial");
		expect(f.container.querySelector("output")?.textContent).toBe("initial");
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
		expect(
			new URLSearchParams(f.history.location.search).get(
				family === "items" ? "view" : "filter",
			),
		).toBe(family === "items" ? "with-note" : "unused");
		expect(
			changes.filter(
				(href) => new URLSearchParams(href.split("?")[1]).get("query") === "wood",
			),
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
	},
);

it("retires typed input on external queries, Back/Forward and a reused project route", async () => {
	const f = await createFixtureFn();
	await act(async () => {
		f.history.push("/desktop/studio/one/images?query=next&filter=unused");
	});
	await f.typeFn("abandoned");
	await act(async () => f.history.back());
	expect(f.inputFn().value).toBe("initial");
	await f.advanceFn(500);
	expect(f.queryFn()).toBe("initial");
	await f.typeFn("also abandoned");
	await act(async () => f.history.forward());
	expect(f.inputFn().value).toBe("next");
	await f.advanceFn(500);
	expect(f.queryFn()).toBe("next");
	await f.typeFn("old project draft");
	await act(async () => {
		f.history.replace("/desktop/studio/two/images?query=other&filter=all");
	});
	expect(f.inputFn().value).toBe("other");
	await f.advanceFn(500);
	expect(f.history.location.pathname).toBe("/desktop/studio/two/images");
	expect(f.queryFn()).toBe("other");
});

it("publishes input from the validated fallback of a non-string history query", async () => {
	const f = await createFixtureFn();
	await act(async () => f.history.replace("/desktop/studio/one/images?query=123&filter=all"));
	expect(f.inputFn().value).toBe("");
	await f.typeFn("wood");
	expect(f.inputFn().value).toBe("wood");
	await f.advanceFn(250);
	expect(f.queryFn()).toBe("wood");
	expect(f.container.querySelector("output")?.textContent).toBe("wood");
});

it("rejects an old search still waiting in admission after a newer input has committed", async () => {
	const f = await createFixtureFn();
	let releaseFn: () => void = () => undefined;
	const gate = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	const stopFn = f.history.block({
		enableBeforeUnload: false,
		blockerFn: async ({ nextLocation }) => {
			if (new URLSearchParams(nextLocation.search).get("query") === "old") await gate;
			return false;
		},
	});
	await f.typeFn("old");
	await f.advanceFn(250);
	expect(f.queryFn()).toBe("initial");
	await f.typeFn("new");
	await f.advanceFn(250);
	expect(f.queryFn()).toBe("new");
	await act(async () => releaseFn());
	await f.advanceFn(500);
	expect(f.queryFn()).toBe("new");
	expect(f.inputFn().value).toBe("new");
	stopFn();
});

it("rejects admitted input after unmount even when the navigation guard releases late", async () => {
	const f = await createFixtureFn();
	let releaseFn: () => void = () => undefined;
	const gate = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	const stopFn = f.history.block({
		enableBeforeUnload: false,
		blockerFn: async () => {
			await gate;
			return false;
		},
	});
	await f.typeFn("retired");
	await f.advanceFn(250);
	await f.unmountFn();
	await act(async () => releaseFn());
	await f.advanceFn(500);
	expect(f.queryFn()).toBe("initial");
	stopFn();
});

it("keeps accepted input visible until the rendered route acknowledges a slow query load", async () => {
	const f = await createFixtureFn();
	let releaseFn: () => void = () => undefined;
	const gate = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	f.images.options.beforeLoad = async ({ search }) => {
		if (search.query === "accepted") await gate;
	};
	await f.typeFn("accepted");
	await f.advanceFn(250);
	expect(f.queryFn()).toBe("accepted");
	expect(f.inputFn().value).toBe("accepted");
	expect(f.container.querySelector("output")?.textContent).toBe("initial");
	await f.typeFn("acceptedx");
	await f.typeFn("accepted");
	expect(f.inputFn().value).toBe("accepted");
	await f.advanceFn(500);
	expect(f.queryFn()).toBe("accepted");
	await act(async () => releaseFn());
	await f.advanceFn(1);
	expect(f.inputFn().value).toBe("accepted");
	expect(f.container.querySelector("output")?.textContent).toBe("accepted");
});

it("does not admit typing from a departing catalog into an accepted destination whose loader is waiting", async () => {
	const f = await createFixtureFn();
	let releaseFn: () => void = () => undefined;
	const gate = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	f.artwork.options.beforeLoad = async () => {
		await gate;
	};
	await act(async () => {
		void f.router.navigate({
			to: "/desktop/studio/$projectId/artwork",
			params: {
				projectId: "one",
			},
			search: {
				query: "destination",
				filter: "all",
			},
		});
	});
	expect(f.inputFn().value).toBe("initial");
	await f.typeFn("departing text");
	await f.advanceFn(500);
	expect(f.queryFn()).toBe("destination");
	expect(f.history.location.pathname).toBe("/desktop/studio/one/artwork");
	await act(async () => releaseFn());
	await f.advanceFn(1);
	expect(f.inputFn().value).toBe("destination");
});

it("rebuilds a waiting query from a newly accepted filter without replaying the older parameters", async () => {
	const f = await createFixtureFn();
	let releaseFn: () => void = () => undefined;
	const gate = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	const stopFn = f.history.block({
		enableBeforeUnload: false,
		blockerFn: async ({ nextLocation }) => {
			const search = new URLSearchParams(nextLocation.search);
			if (search.get("query") === "wood" && search.get("filter") === "all") await gate;
			return false;
		},
	});
	await f.typeFn("wood");
	await f.advanceFn(250);
	await act(async () =>
		f.container.querySelector<HTMLButtonElement>('[data-ui="TestFilter"]')!.click(),
	);
	expect(f.queryFn()).toBe("initial");
	expect(f.inputFn().value).toBe("wood");
	await act(async () => releaseFn());
	await f.advanceFn(250);
	expect(f.queryFn()).toBe("wood");
	expect(new URLSearchParams(f.history.location.search).get("filter")).toBe("unused");
	stopFn();
});

it.each([
	"search-first",
	"departure-first",
] as const)(
	"keeps a successor query authoritative with a pre-existing async guard (%s)",
	async (order) => {
		let releaseFn: () => void = () => undefined;
		const gate = new Promise<void>((resolveFn) => {
			releaseFn = resolveFn;
		});
		const f = await createFixtureFn("images", "desktop", async (href) => {
			if (
				order === "search-first"
					? new URLSearchParams(href.split("?")[1]).get("query") === "old"
					: href.includes("/two/")
			)
				await gate;
			return false;
		});
		await f.typeFn("old");
		if (order === "search-first") await f.advanceFn(250);
		await act(async () => {
			void f.router.navigate({
				to: "/desktop/studio/$projectId/images",
				params: {
					projectId: "two",
				},
				search: {
					query: "successor",
					filter: "all",
				},
			});
		});
		await f.advanceFn(250);
		await act(async () => releaseFn());
		await f.advanceFn(500);
		expect(f.history.location.pathname).toBe("/desktop/studio/two/images");
		expect(f.queryFn()).toBe("successor");
		expect(f.inputFn().value).toBe("successor");
	},
);
