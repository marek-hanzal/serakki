export namespace LauncherStartup {
	export interface Result {
		readonly defaultPackageId: string | null;
	}

	export interface Props {
		readonly heroUrl: string;
	}
}
