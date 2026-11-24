// @vitest-environment jsdom
import { act } from "react";
import { expect, it } from "vitest";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { createFixtureFn } from "~test/atmosphere-authoring/ui/StudioAtmosphereRoute.test/fixture";

// Default phase UIDs follow their daily order.
const dawnUid = 3;
const morningUid = 4;
const noonUid = 5;
const formPath = `/studio/view-a/atmospheres/${U.atmosphere}/form`;

it("opens the phase and Transition pane that hold a failed Save's blend issue once", async () => {
	const f = await createFixtureFn(`${formPath}?section=timeline&phaseUid=${dawnUid}`);
	const phaseStartFn = () => f.queryFn('input[data-ui="AtmospherePhaseTime"]');
	try {
		expect(phaseStartFn()).toHaveProperty("value", "06:00");
		// Dawn at 07:00 leaves Morning's 45-minute blend 30 minutes after it.
		await f.commitFieldFn("Phase start", "07:00");
		expect(f.queryFn('[data-ui="AtmosphereBlendDuration"]')).toBeNull();
		await f.clickFn("save changes");
		await act(async () => undefined);
		expect(f.router.state.location.search).toMatchObject({
			section: "timeline",
			phaseUid: morningUid,
		});
		expect(phaseStartFn()).toHaveProperty("value", "07:30");
		expect(
			f.queryFn('[data-ui="StudioFormDetailPanel"][data-ui-title="Transition"]'),
		).not.toBeNull();
		expect(f.queryFn('[data-ui="AtmosphereBlendDuration"]')?.dataset.uiInvalid).toBe("true");
		// The unedited issue stands, yet remounted timelines never replay the reveal.
		await f.clickFn("open section general");
		await f.clickFn("open section timeline");
		expect(f.router.state.location.search).toEqual({
			section: "timeline",
		});
		expect(phaseStartFn()).toBeNull();
		await f.navigateFn(`${formPath}?section=timeline&phaseUid=${noonUid}`);
		expect(phaseStartFn()).toHaveProperty("value", "12:00");
		expect(f.queryFn('[data-ui="AtmosphereBlendDuration"]')).toBeNull();
	} finally {
		await f.closeFn();
	}
});

it("opens General for a failed Save's General lighting issue", async () => {
	const f = await createFixtureFn(`${formPath}?section=general`);
	try {
		await f.commitFieldFn("Shadow capacity", "0");
		await f.clickFn("open section timeline");
		await f.clickFn("save changes");
		await act(async () => undefined);
		expect(f.router.state.location.search).toMatchObject({
			section: "general",
		});
	} finally {
		await f.closeFn();
	}
});

it("opens a revealed phase only for the timeline visit it arrives in", async () => {
	const f = await createFixtureFn(
		`/studio/view-a/atmospheres/${U.atmosphere}/detail?section=timeline&entryUid=${morningUid}`,
	);
	try {
		await f.nextFrameFn();
		expect(f.queryFn('[data-ui="AtmospherePhaseDetail"]')).not.toBeNull();
		await f.clickFn("open section general");
		await f.clickFn("open section timeline");
		expect(f.router.state.location.search).toEqual({
			section: "timeline",
		});
		expect(f.queryFn('[data-ui="AtmospherePhaseDetail"]')).toBeNull();
	} finally {
		await f.closeFn();
	}
});
