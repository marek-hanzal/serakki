// @vitest-environment jsdom
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { mountProjectFormFn } from "./ProjectFormCommands.lifecycle.test/fixture";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { useProjectFormController } from "~studio/project-authoring/ui/useProjectFormController";

it("prunes masked draft Items on Project Save and still rejects out-of-bounds placements", async () => {
	const f = await mountProjectFormFn();
	try {
		const original = f.readFn().board.space;
		if (original === undefined) throw new Error("Missing initial Space.");
		await act(async () =>
			f.readFn().board.paintMaskFn(
				[
					{
						x: 0,
						y: 0,
					},
				],
				false,
			),
		);
		expect(f.readFn().board.space?.board).toEqual(original.board);
		expect(original.board).toHaveLength(1);
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
		await act(async () => expect(await f.readFn().controller.saveFn()).toBe(true));
		const saved = GameConfigSchema.parse(f.replaceConfigFn.mock.lastCall?.[0].config);
		expect(saved.spaces[0]).toMatchObject({
			mask: [
				{
					x: 0,
					y: 0,
				},
			],
			board: [],
		});
		await act(async () =>
			f.router.navigate({
				href: "/studio/project-one/project/form/board",
			}),
		);
		expect(f.readFn().board.space?.board).toEqual([]);
		const form = f.readFn().controller.form;
		await act(async () =>
			form.setFieldValue("spaces", (spaces) =>
				spaces.map((space) =>
					space.uid === original.uid
						? {
								...space,
								board: [
									{
										itemUid: U.water,
										x: space.width,
										y: 0,
									},
								],
							}
						: space,
				),
			),
		);
		await act(async () => expect(await f.readFn().controller.saveFn()).toBe(false));
		expect(f.replaceConfigFn).toHaveBeenCalledOnce();
		expect(form.state.values.spaces[0]?.board).toEqual([
			{
				itemUid: U.water,
				x: original.width,
				y: 0,
			},
		]);
	} finally {
		await f.unmountFn();
	}
});

// A placement outside Space third's 2 × 2 Board is a form issue that reveals that Space.
const placeOutsideThirdFn = (form: useProjectFormController.Output["form"]) =>
	form.setFieldValue("spaces", (spaces) =>
		spaces.map((space) =>
			space.uid === U.third
				? {
						...space,
						board: [
							{
								itemUid: U.water,
								x: space.width,
								y: 0,
							},
						],
					}
				: space,
		),
	);

it("clears failed Save feedback on edit and reveals the invalid Space on the next Save", async () => {
	const f = await mountProjectFormFn();
	try {
		await act(async () =>
			f.router.navigate({
				href: "/studio/project-one/project/form/board",
			}),
		);
		const form = f.readFn().controller.form;
		await act(async () => {
			placeOutsideThirdFn(form);
			f.readFn().board.selectSpaceFn(U.second);
		});
		await act(async () => expect(await f.readFn().controller.saveFn()).toBe(false));
		expect(f.readFn().board.selectedSpace).toBe(U.third);
		expect(f.readFn().board.error).toBeDefined();
		await act(async () => form.setFieldValue("title", "Retained Board draft"));
		expect(f.readFn().board.selectedSpace).toBe(U.third);
		expect(f.readFn().board.error).toBeUndefined();
		expect(f.readFn().controller.error).toBeUndefined();
		await act(async () => f.readFn().board.selectSpaceFn(U.initial));
		expect(f.readFn().board.selectedSpace).toBe(U.initial);
		expect(f.readFn().board.error).toBeUndefined();
		await act(async () => expect(await f.readFn().controller.saveFn()).toBe(false));
		expect(f.readFn().board.selectedSpace).toBe(U.third);
		expect(f.readFn().board.error).toBeDefined();
		expect(f.readFn().controller.form).toBe(form);
		expect(form.state.values.title).toBe("Retained Board draft");
		expect(form.state.values.spaces.find(({ uid }) => uid === U.third)?.board).toHaveLength(1);
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await f.unmountFn();
	}
});

it("keeps the manually selected Space after a late failed-Save navigation", async () => {
	const f = await mountProjectFormFn();
	const gate = Promise.withResolvers<void>();
	const arrived = Promise.withResolvers<void>();
	let saving: Promise<boolean> | undefined;
	const commitFn = f.router.commitLocation.bind(f.router);
	const navigation = vi
		.spyOn(f.router, "commitLocation")
		.mockImplementationOnce(async (options) => {
			await commitFn(options);
			arrived.resolve();
			await gate.promise;
		});
	try {
		const form = f.readFn().controller.form;
		await act(async () => placeOutsideThirdFn(form));
		await act(async () => {
			saving = f.readFn().controller.saveFn();
			await arrived.promise;
		});
		expect(f.readFn().board.selectedSpace).toBe(U.third);
		await act(async () => f.readFn().board.selectSpaceFn(U.second));
		await act(async () => {
			gate.resolve();
			await saving;
		});
		expect(f.readFn().board.selectedSpace).toBe(U.second);
		expect(f.readFn().controller.form).toBe(form);
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		gate.resolve();
		await saving;
		navigation.mockRestore();
		await f.unmountFn();
	}
});
