import { match, P } from "ts-pattern";
import type { CompletionStatus } from "~studio-electron/contract/cli/CompletionStatus";
import type { InstallationStatus } from "~studio-electron/contract/cli/InstallationStatus";
import { constants } from "node:fs";
import {
	access,
	chmod,
	link,
	mkdir,
	mkdtemp,
	open,
	readFile,
	rename,
	rm,
	stat,
	unlink,
	writeFile,
} from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { Effect } from "effect";

type ManagedFileInspection =
	| {
			readonly type: "missing" | "installed" | "repairable";
	  }
	| {
			readonly type: "conflict";
			readonly message: string;
			readonly replaceable: boolean;
	  };

const isMissingFn = (cause: unknown) =>
	typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT";

export namespace createManagedFileFx {
	export interface Props {
		readonly path: string;
		readonly managedPrefix?: string;
		readonly mode: number;
		readonly subject: string;
		readonly readExpectedContentsFn: () => Promise<string | Uint8Array>;
		readonly executable?: boolean;
	}
}

/** Explicit replacement admits foreign files, while unavailable targets and directories stay protected. */
export const admitManagedFileReplacementFn = (status: CompletionStatus | InstallationStatus) =>
	match(status)
		.returnType<"keep" | "create" | "replace">()
		.with(
			{
				type: "installed",
			},
			() => "keep",
		)
		.with(
			{
				type: "unavailable",
			},
			{
				type: "conflict",
				replaceable: false,
			},
			(status) => {
				throw new Error(status.message);
			},
		)
		.with(
			{
				type: "not-installed",
			},
			() => "create",
		)
		.with(
			{
				type: P.union("conflict", "repairable"),
			},
			() => "replace",
		)
		.exhaustive();

/** Binary commands own exact bytes; generated completion owns its text prefix. */
export const createManagedFileFx = Effect.fn("createManagedFileFx")(function* ({
	path,
	managedPrefix,
	mode,
	subject,
	readExpectedContentsFn,
	executable = false,
}: createManagedFileFx.Props) {
	const assertManagedHandleFn = async (handle: FileHandle) => {
		const opened = await handle.stat();
		const contents = await handle.readFile();
		const owned =
			managedPrefix === undefined
				? contents.equals(Buffer.from(await readExpectedContentsFn()))
				: contents
						.subarray(0, Buffer.byteLength(managedPrefix))
						.equals(Buffer.from(managedPrefix));
		if (!opened.isFile() || !owned) {
			throw new Error(`${subject} at ${path} is no longer managed by Serakki.`);
		}
		return opened;
	};

	const inspectFn = async (): Promise<ManagedFileInspection> => {
		let file;
		try {
			file = await stat(path);
		} catch (cause) {
			if (isMissingFn(cause)) {
				return {
					type: "missing",
				};
			}
			throw cause;
		}
		if (!file.isFile()) {
			return {
				type: "conflict",
				message: `A non-file path already exists at ${path} and cannot be replaced.`,
				replaceable: false,
			};
		}
		const existingContents = await readFile(path);
		if (existingContents.equals(Buffer.from(await readExpectedContentsFn()))) {
			if (!executable) {
				return {
					type: "installed",
				};
			}
			try {
				await access(path, constants.X_OK);
				return {
					type: "installed",
				};
			} catch {
				return {
					type: "repairable",
				};
			}
		}
		if (
			managedPrefix !== undefined &&
			existingContents
				.subarray(0, Buffer.byteLength(managedPrefix))
				.equals(Buffer.from(managedPrefix))
		) {
			return {
				type: "repairable",
			};
		}
		return {
			type: "conflict",
			message: `Another file already exists at ${path}.`,
			replaceable: true,
		};
	};

	const repairFn = async () => {
		const handle = await open(path, "r+");
		try {
			await assertManagedHandleFn(handle);
			const contents = await readExpectedContentsFn();
			if (typeof contents === "string") {
				await handle.truncate(0);
				await handle.write(contents, 0, "utf8");
			}
			if (executable) await handle.chmod(mode);
		} finally {
			await handle.close();
		}
	};

	const publishFn = async (replaceExisting: boolean) => {
		const directory = dirname(path);
		await mkdir(directory, {
			recursive: true,
		});
		const temporaryDirectory = await mkdtemp(join(directory, ".serakki-cli-"));
		const temporaryPath = join(temporaryDirectory, basename(path));
		try {
			await writeFile(temporaryPath, await readExpectedContentsFn(), {
				encoding: "utf8",
				flag: "wx",
				mode,
			});
			if (executable) await chmod(temporaryPath, mode);
			if (replaceExisting) {
				await rename(temporaryPath, path);
			} else {
				await link(temporaryPath, path);
			}
		} finally {
			await rm(temporaryDirectory, {
				recursive: true,
				force: true,
			});
		}
	};

	const removeFn = async () => {
		const handle = await open(path, "r");
		try {
			const opened = await assertManagedHandleFn(handle);
			const directory = dirname(path);
			const claimDirectory = await mkdtemp(join(directory, ".serakki-cli-removal-"));
			const claimedPath = join(claimDirectory, basename(path));
			try {
				await rename(path, claimedPath);
			} catch (cause) {
				await rm(claimDirectory, {
					recursive: true,
					force: true,
				});
				throw cause;
			}
			const claimed = await stat(claimedPath);
			if (claimed.dev !== opened.dev || claimed.ino !== opened.ino) {
				throw new Error(
					`${subject} changed during removal. The unexpected file was preserved at ${claimedPath}.`,
				);
			}
			await unlink(claimedPath);
			await rm(claimDirectory, {
				recursive: true,
				force: true,
			});
		} finally {
			await handle.close();
		}
	};

	return {
		inspectFn,
		publishFn,
		removeFn,
		repairFn,
	} as const;
});
