# Third-party notices

Repository-only compiler of [`licenses/THIRD-PARTY-NOTICES.txt`](../../licenses/THIRD-PARTY-NOTICES.txt),
the notices file every Serakki distribution ships. [`src/compile.ts`](src/compile.ts) owns its
inputs and format; [architecture](../../docs/engineering/architecture.md#delivery) owns where it ships.

```text
mise -C tool/licenses install
mise -C tool/licenses run install
mise -C tool/licenses run compile
mise -C tool/licenses run check
```

The compiler reads the installed packages of `@game`, `@studio`, `@web` and `@cli`, so install
those modules first. Recompile after a dependency change or an edit under `licenses/`, and commit
the result; `check` fails while the committed file is stale.
