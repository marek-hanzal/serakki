// Static entry HTML must reject failed links before its form paints, without waiting for hydration or Node.
const accountEntryErrorScript = `{
const entry = location.pathname.replace(/[/]$/, "");
const search = new URLSearchParams(location.search);
if ((entry === "/login" || entry === "/register") && search.has("error")) {
  const destination = new URL(entry + "/link-expired", location.origin);
  const returns = search.getAll("return");
  if (returns.length === 1) destination.searchParams.set("return", returns[0]);
  const policy = document.createElement("meta");
  policy.name = "referrer";
  policy.content = "no-referrer";
  document.head.append(policy);
  document.documentElement.hidden = true;
  location.replace(destination.href);
}
}`;

export function AccountEntryErrorScript() {
	return (
		<script
			dangerouslySetInnerHTML={{
				__html: accountEntryErrorScript,
			}}
		/>
	);
}
