import { match, P } from "ts-pattern";
import { constants } from "node:fs";
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Effect, Semaphore } from "effect";

import type { InstallationStatus } from "~studio-electron/contract/cli/InstallationStatus";
import { ElectronMainError } from "../ElectronMainError";
import { admitManagedFileReplacementFn, createManagedFileFx } from "./createManagedFileFx";

/** Main-process ownership of the user's copied CLI executable. */
export interface Installation {
	readonly readStatusFx: Effect.Effect<InstallationStatus, ElectronMainError, never>;
	readonly installFx: Effect.Effect<InstallationStatus, ElectronMainError, never>;
	readonly replaceFx: Effect.Effect<InstallationStatus, ElectronMainError, never>;
	readonly uninstallFx: Effect.Effect<InstallationStatus, ElectronMainError, never>;
}

export namespace createInstallationFx {
	export interface Props {
		readonly commandPath: string;
		readonly executablePath: string;
		readonly unavailableMessage?: string;
	}
}

/** Copies the bundled executable; another build or foreign file requires explicit replacement. */
export const createInstallationFx = Effect.fn("createInstallationFx")(function* ({
	commandPath,
	executablePath,
	unavailableMessage,
}: createInstallationFx.Props) {
	const semaphore = yield* Semaphore.make(1);
	const resolvedExecutablePath = resolve(executablePath);
	const managedFile = yield* createManagedFileFx({
		path: commandPath,
		mode: 0o755,
		subject: "The CLI command",
		readExpectedContentsFn: () => readFile(resolvedExecutablePath),
		executable: true,
	});

	const readStatusFn = async (): Promise<InstallationStatus> => {
		if (unavailableMessage !== undefined) {
			return {
				type: "unavailable",
				message: unavailableMessage,
			};
		}
		try {
			await access(resolvedExecutablePath, constants.X_OK);
		} catch (cause) {
			return {
				type: "unavailable",
				message: `The packaged serakki-cli executable is unavailable: ${String(cause)}`,
			};
		}

		const inspection = await managedFile.inspectFn();
		return match(inspection)
			.returnType<InstallationStatus>()
			.with(
				{
					type: "conflict",
				},
				(inspection) => ({
					type: "conflict",
					message: inspection.message,
					replaceable: inspection.replaceable,
				}),
			)
			.with(
				{
					type: "repairable",
				},
				() => ({
					type: "repairable",
					message:
						"serakki-cli executable permissions changed. Repair the command to make it executable.",
				}),
			)
			.with(
				{
					type: "installed",
				},
				() => ({
					type: "installed",
					commandPath,
				}),
			)
			.with(
				{
					type: "missing",
				},
				() => ({
					type: "not-installed",
					commandPath,
				}),
			)
			.exhaustive();
	};

	const operationFx = (name: string, runFn: () => Promise<InstallationStatus>) =>
		Effect.tryPromise({
			try: runFn,
			catch: (cause) =>
				new ElectronMainError({
					operation: name,
					cause,
				}),
		});

	const readStatusFx = operationFx("read the CLI installation", readStatusFn);
	const installFx = semaphore.withPermits(1)(
		operationFx("install the CLI command", async () => {
			return match(await readStatusFn())
				.returnType<InstallationStatus | Promise<InstallationStatus>>()
				.with(
					{
						type: "installed",
					},
					(status) => status,
				)
				.with(
					{
						type: P.union("unavailable", "conflict"),
					},
					(status) => {
						throw new Error(status.message);
					},
				)
				.with(
					{
						type: "repairable",
					},
					async () => {
						await managedFile.repairFn();
						return readStatusFn();
					},
				)
				.with(
					{
						type: "not-installed",
					},
					async () => {
						await managedFile.publishFn(false);
						return readStatusFn();
					},
				)
				.exhaustive();
		}),
	);
	const replaceFx = semaphore.withPermits(1)(
		operationFx("replace the CLI command", async () => {
			const status = await readStatusFn();
			const admission = admitManagedFileReplacementFn(status);
			if (admission === "keep") return status;
			await managedFile.publishFn(admission === "replace");
			return readStatusFn();
		}),
	);
	const uninstallFx = semaphore.withPermits(1)(
		operationFx("uninstall the CLI command", async () => {
			return match(await readStatusFn())
				.returnType<InstallationStatus | Promise<InstallationStatus>>()
				.with(
					{
						type: "not-installed",
					},
					(status) => status,
				)
				.with(
					{
						type: P.union("unavailable", "conflict"),
					},
					(status) => {
						throw new Error(status.message);
					},
				)
				.with(
					{
						type: P.union("installed", "repairable"),
					},
					async () => {
						await managedFile.removeFn();
						return readStatusFn();
					},
				)
				.exhaustive();
		}),
	);

	return {
		readStatusFx,
		installFx,
		replaceFx,
		uninstallFx,
	} satisfies Installation;
});
