# Engine save/restore

Compare a continuously running native Session against one repeatedly restored from SKB3 saves.
See [scenarios, limits and reports](../../docs/engineering/development.md#engine-save-and-restore).

```text
mise -C tool/restore trust
mise -C tool/restore run install
mise -C tool/restore run native
mise -C tool/restore run repro
mise -C tool/restore run dense
```
