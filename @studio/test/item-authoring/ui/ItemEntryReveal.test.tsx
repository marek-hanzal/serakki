// @vitest-environment jsdom
import { createFixtureFn } from "~test/item-authoring/support/itemRouterFixture";
import { useParams, useSearch } from "@tanstack/react-router";
import { Effect } from "effect";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { readSectionIdFn } from "~studio/item-authoring/fn/readSectionIdFn";
import { DetailSectionRoute } from "~studio/item-authoring/ui/DetailSectionRoute";
import { Form } from "~studio/item-authoring/ui/Form";
import { ProductionSection } from "~studio/item-authoring/ui/ProductionSection";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import type { TestRendererApi } from "~test/support/type/TestRendererApi";

const lineUids = [
	0xe0000001,
	0xe0000002,
	0xe0000003,
] as const;

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
let session: ReturnType<typeof useFormSession> | undefined;
const scrollIntoViewFn = vi.fn();

const Probe = () => {
	session = useFormSession();
	return null;
};

const FormView = () => {
	const { itemUid, sectionId } = useParams({
		strict: false,
	});
	const search = useSearch({
		strict: false,
	});
	return (
		<Form
			uid={IdKeySchema.parse(itemUid)}
			sectionId={readSectionIdFn(sectionId, "form")}
			seed={{}}
			selection={{
				productionUid: IdSchema.safeParse(search.productionUid).data,
			}}
		>
			<ProductionSection />
			<Probe />
		</Form>
	);
};

const readProjectFn = () => {
	const project = RendererAtomRegistry.get(StudioProjectAtom("view-a"));
	if (project === undefined) throw new Error("Missing project.");
	return project;
};

const readSessionFn = () => {
	if (session === undefined) throw new Error("Missing Item form.");
	return session;
};

const nextFrameFn = () =>
	new Promise<void>((resolve) =>
		requestAnimationFrame(() => {
			resolve();
		}),
	);

const readCardFn = (uid: number) =>
	fixture?.host.querySelector<HTMLElement>(
		`[data-ui="StudioProductionLineDetail"][data-ui-entry-uid="${uid}"]`,
	) ?? null;

/** Water gains three Production Lines and the Edit form opens with the middle one selected. */
const mountFn = async () => {
	fixture = await createFixtureFn({
		initialPath: "/studio/view-a/project",
		formViewFn: () => <FormView />,
		detailViewFn: () => <DetailSectionRoute />,
	});
	const f = fixture;
	const project = readProjectFn();
	const water = project.config.itemById.get(U.water);
	if (water === undefined) throw new Error("Missing Water.");
	const item = ItemSchema.parse({
		...water,
		production: {
			lines: lineUids.map((uid, index) => ({
				uid,
				title: `Line ${index + 1}`,
				input: [],
				outcome: {
					type: "sequence",
					outcome: [],
				},
				runtimeMs: 1000,
			})),
		},
	});
	await act(async () =>
		RendererAtomRegistry.set(StudioProjectAtom("view-a"), {
			replacement: {
				...project,
				config: {
					...project.config,
					itemById: new Map(project.config.itemById).set(U.water, item),
				},
			},
		}),
	);
	const writeFn = vi.fn<TestRendererApi.Api["studio"]["replaceConfigFn"]>(async (request) => {
		const current = readProjectFn();
		return {
			type: "success",
			value: serializeProjectFn({
				...current,
				config: prepareGameConfigFn(request.config),
				previousRevision: request.expectedRevision,
				revision: request.expectedRevision + 1,
			}),
		};
	});
	const bridge: unknown = Reflect.get(globalThis, "serakkiStudio");
	if (typeof bridge !== "object" || bridge === null) throw new Error("Missing bridge.");
	const studio: unknown = Reflect.get(bridge, "studio");
	if (typeof studio !== "object" || studio === null) throw new Error("Missing Studio.");
	Object.assign(studio, {
		replaceConfigFn: writeFn,
	});
	const board = RendererRuntime.runSync(StudioBoardGameResource);
	vi.spyOn(board, "publishFx").mockImplementation(() => Effect.void);
	await f.navigateFn(
		`/studio/view-a/items/${U.water}/form/production?productionUid=${lineUids[1]}`,
	);
	return {
		...f,
		writeFn,
	};
};

beforeEach(() => {
	// jsdom has no layout, so the reveal's scroll is observed on the element it targets.
	Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
		configurable: true,
		value: scrollIntoViewFn,
	});
});

afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	session = undefined;
	scrollIntoViewFn.mockReset();
	Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
	vi.restoreAllMocks();
});

/** Saves the Edit opened on Line 2 and waits until the View has consumed its reveal key. */
const saveAndRevealFn = async (f: Awaited<ReturnType<typeof mountFn>>) => {
	await act(async () =>
		readSessionFn().editFn({
			title: "Edited Water",
		}),
	);
	await act(async () => {
		await readSessionFn().saveFn();
	});
	expect(f.router.state.location.pathname).toBe(
		`/studio/view-a/items/${U.water}/detail/production`,
	);
	await vi.waitFor(() => expect(scrollIntoViewFn).toHaveBeenCalledOnce());
	await vi.waitFor(() => expect(f.router.state.location.search).toEqual({}));
};

it("returns a Save to the View with the open Line named, then centers and highlights its card once", async () => {
	const f = await mountFn();
	expect(readSessionFn().detailSearch.entryUid).toBe(lineUids[1]);
	await saveAndRevealFn(f);
	const card = readCardFn(lineUids[1]);
	expect(card).not.toBeNull();
	expect(scrollIntoViewFn.mock.contexts[0]).toBe(card);
	expect(scrollIntoViewFn).toHaveBeenCalledWith({
		behavior: "smooth",
		block: "center",
	});
	// The pulse outlives the consumed key.
	expect(card?.dataset.uiRevealed).toBe("true");
	// A canonical re-render of the same visit neither scrolls nor pulses again.
	await act(async () =>
		RendererAtomRegistry.set(StudioProjectAtom("view-a"), {
			replacement: {
				...readProjectFn(),
				revision: readProjectFn().revision + 1,
			},
		}),
	);
	await act(nextFrameFn);
	expect(scrollIntoViewFn).toHaveBeenCalledOnce();
});

it("does not replay a consumed reveal when Back returns to that View entry", async () => {
	const f = await mountFn();
	await saveAndRevealFn(f);
	await f.navigateFn(
		`/studio/view-a/items/${U.water}/form/production?productionUid=${lineUids[0]}`,
	);
	await vi.waitFor(() => expect(readSessionFn().detailSearch.entryUid).toBe(lineUids[0]));
	await act(async () => f.router.history.back());
	await vi.waitFor(() =>
		expect(f.router.state.location.pathname).toBe(
			`/studio/view-a/items/${U.water}/detail/production`,
		),
	);
	expect(readCardFn(lineUids[1])).not.toBeNull();
	await act(nextFrameFn);
	expect(scrollIntoViewFn).toHaveBeenCalledOnce();
});

it("returns a Discard of a new Line to the View without revealing anything", async () => {
	const f = await mountFn();
	const unsaved = RendererRuntime.runSync(StudioUnsavedChanges);
	await act(async () =>
		f.host.querySelector<HTMLElement>('[data-action="open collection add options"]')?.click(),
	);
	await vi.waitFor(() =>
		expect(readSessionFn().value.production?.lines).toHaveLength(lineUids.length + 1),
	);
	const added = readSessionFn().value.production?.lines.at(-1)?.uid;
	expect(added).not.toBeUndefined();
	await vi.waitFor(() => expect(readSessionFn().detailSearch.entryUid).toBe(added));
	await act(async () => readSessionFn().discardFn());
	await act(async () => unsaved.decideFn("discard"));
	await vi.waitFor(() =>
		expect(f.router.state.location.pathname).toBe(
			`/studio/view-a/items/${U.water}/detail/production`,
		),
	);
	expect(readCardFn(lineUids[0])).not.toBeNull();
	await act(nextFrameFn);
	expect(scrollIntoViewFn).not.toHaveBeenCalled();
	expect(f.host.querySelector('[data-ui-revealed="true"]')).toBeNull();
});
