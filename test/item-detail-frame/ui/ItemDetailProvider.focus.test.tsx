// @vitest-environment jsdom

import { Effect } from "effect";
import { act, useState } from "react";
import { afterAll, beforeAll, expect, it } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { useItemDetailFocus } from "~/item-detail/ui/useItemDetailFocus";
import { ItemSpotlight } from "~/ui/ui/ItemSpotlight";

import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import {
	completeEnter,
	completeExit,
	openItemDetail,
	renderProvider,
} from "../support/ItemDetailProviderFixture";

const Detail = () => {
	const { state } = useItemDetailControl();
	if (state.phase === "closed") return null;
	return <VisibleDetail state={state} />;
};

const VisibleDetail = ({
	state,
}: {
	readonly state: Exclude<
		ReturnType<typeof useItemDetailControl>["state"],
		{
			readonly phase: "closed";
		}
	>;
}) => {
	const { overlayRef } = useItemDetailFocus({
		phase: state.phase,
		origin: state.target.origin,
		restoreFocus: state.phase !== "exiting" || state.restoreFocus,
		focusKey: state.target.kind === "runtime" ? state.target.itemId : state.target.itemUid,
	});
	return (
		<div
			ref={overlayRef}
			data-ui="DetailFocus"
		>
			<button type="button">Close Detail</button>
		</div>
	);
};

const Probe = () => {
	const [search, setSearchFn] = useState(false);
	return (
		<>
			<main
				data-ui="GameShell"
				tabIndex={-1}
			>
				<Detail />
			</main>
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

const openSearchFn = async () => {
	const button = Array.from(document.querySelectorAll("button")).find(
		(element) => element.textContent === "Search Items",
	);
	if (button === undefined) throw new Error("Missing search opener.");
	await act(async () => button.click());
	const input = document.querySelector<HTMLInputElement>('[data-ui="StudioItemSpotlight"] input');
	if (input === null) throw new Error("Missing Spotlight input.");
	expect(document.activeElement).toBe(input);
	return input;
};

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

it("lets foreground Spotlight consume Escape without closing the underlying Detail", async () => {
	const { readControl } = await renderProvider({}, <Probe />);
	await act(async () =>
		openItemDetail(readControl(), {
			itemId: "runtime:first",
		}),
	);
	const entering = readControl().state;
	if (entering.phase !== "entering") throw new Error("Expected entering Detail.");
	await act(async () => completeEnter(readControl(), entering.generation));
	const open = readControl().state;
	const input = await openSearchFn();
	await act(async () =>
		input.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true,
			}),
		),
	);
	expect(document.querySelector('[data-ui="StudioItemSpotlight"]')).toBeNull();
	expect(readControl().state).toBe(open);
	expect(document.activeElement?.textContent).toBe("Close Detail");
	await act(async () =>
		document.activeElement?.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true,
			}),
		),
	);
	expect(readControl().state.phase).toBe("exiting");
	await act(async () => completeExit(readControl(), entering.generation));
});
