// @vitest-environment jsdom

import { Effect, Layer } from "effect";
import { act, useState } from "react";
import { afterAll, beforeAll, expect, it } from "vitest";

import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { ItemSpotlight } from "~/primitive/ui/ItemSpotlight";

import {
	completeEnter,
	completeExit,
	openItemDetail,
	renderProvider,
} from "../support/ItemDetailProviderFixture";

const Probe = () => {
	const [search, setSearchFn] = useState(false);
	return (
		<>
			<button
				type="button"
				onClick={() => setSearchFn(true)}
			>
				Search Items
			</button>
			{search ? (
				<ItemSpotlight
					dataUi="StudioItemSpotlight"
					emptyMessage="No matches"
					placement="viewport"
					onCloseFn={() => setSearchFn(false)}
					onSelectItemFn={() => undefined}
					options={[]}
				/>
			) : null}
		</>
	);
};

const pressEscapeFn = (target: EventTarget) =>
	act(async () => {
		target.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true,
			}),
		);
	});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());

it("lets foreground Spotlight consume Escape without closing the underlying Detail", async () => {
	const { readControl } = await renderProvider({}, <Probe />);
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: 9001,
		}),
	);
	const entering = readControl().state;
	if (entering.phase !== "entering") throw new Error("Expected entering Detail.");
	await act(async () => completeEnter(readControl(), entering.generation));
	const open = readControl().state;
	const button = Array.from(document.querySelectorAll("button")).find(
		(element) => element.textContent === "Search Items",
	);
	if (button === undefined) throw new Error("Missing search opener.");
	await act(async () => button.click());
	const input = document.querySelector<HTMLInputElement>('[data-ui="StudioItemSpotlight"] input');
	if (input === null) throw new Error("Missing Spotlight input.");
	await pressEscapeFn(input);
	expect(document.querySelector('[data-ui="StudioItemSpotlight"]')).toBeNull();
	expect(readControl().state).toBe(open);
	await pressEscapeFn(document.body);
	expect(readControl().state.phase).toBe("exiting");
	await act(async () => completeExit(readControl(), entering.generation));
});
