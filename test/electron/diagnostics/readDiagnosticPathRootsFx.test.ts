import { Effect } from "effect";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

const electron = vi.hoisted(() => ({
	packaged: true,
}));
vi.mock("electron", () => ({
	app: {
		get isPackaged() {
			return electron.packaged;
		},
		getAppPath: () => "/synthetic/source",
	},
}));

import { readDiagnosticPathRootsFx } from "~electron/main/diagnostics/readDiagnosticPathRootsFx";

describe("native diagnostic roots", () => {
	it("uses the installation containing resources and executables, plus the selected data root", () => {
		const original = Object.getOwnPropertyDescriptor(process, "resourcesPath");
		const installation = resolve("/synthetic", "Serakki.app");
		Object.defineProperty(process, "resourcesPath", {
			configurable: true,
			value:
				process.platform === "darwin"
					? join(installation, "Contents", "Resources")
					: join(installation, "resources"),
		});
		try {
			expect(Effect.runSync(readDiagnosticPathRootsFx("/synthetic/data-override"))).toEqual([
				{
					path: installation,
					placeholder: "<app-root>",
				},
				{
					path: "/synthetic/data-override",
					placeholder: "<data-root>",
				},
			]);
			electron.packaged = false;
			expect(Effect.runSync(readDiagnosticPathRootsFx("/synthetic/data-override"))).toEqual([
				{
					path: "/synthetic/source",
					placeholder: "<app-root>",
				},
				{
					path: "/synthetic/data-override",
					placeholder: "<data-root>",
				},
			]);
		} finally {
			electron.packaged = true;
			if (original === undefined) Reflect.deleteProperty(process, "resourcesPath");
			else Object.defineProperty(process, "resourcesPath", original);
		}
	});
});
