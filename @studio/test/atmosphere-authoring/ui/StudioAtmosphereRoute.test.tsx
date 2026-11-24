// @vitest-environment jsdom
import { act } from "react";
import { expect, it } from "vitest";
import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { createFixtureFn } from "~test/atmosphere-authoring/ui/StudioAtmosphereRoute.test/fixture";

// Default phase UIDs follow their daily order.
const dawnUid = 3;
const morningUid = 4;

it("opens the phase and Transition pane that hold a failed Save's blend issue", async () => {
	const f = await createFixtureFn(
		`/studio/view-a/atmospheres/${U.atmosphere}/form?section=timeline&phaseUid=${dawnUid}`,
	);
	try {
		expect(f.queryFn('input[data-ui="AtmospherePhaseTime"]')).toHaveProperty("value", "06:00");
		// Dawn at 07:00 leaves Morning's 45-minute blend 30 minutes after it.
		await f.commitTimeFn("AtmospherePhaseTime", "07:00");
		expect(f.queryFn('[data-ui="AtmosphereBlendDuration"]')).toBeNull();
		await f.clickFn("save changes");
		await act(async () => undefined);
		expect(f.router.state.location.search).toMatchObject({
			section: "timeline",
			phaseUid: morningUid,
		});
		expect(f.queryFn('input[data-ui="AtmospherePhaseTime"]')).toHaveProperty("value", "07:30");
		expect(
			f.queryFn('[data-ui="StudioFormDetailPanel"][data-ui-title="Transition"]'),
		).not.toBeNull();
		expect(f.queryFn('[data-ui="AtmosphereBlendDuration"]')?.dataset.uiInvalid).toBe("true");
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
