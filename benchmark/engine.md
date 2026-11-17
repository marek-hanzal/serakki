# Výkon enginu: v20

Aktuální samostatné jádro v20 žije v `engine-cpp`. Tato iterace drží při pohybu uvnitř Boardu jeho členství, pořadí a populační počty stabilní; mění jen souřadnice, příslušný grid/masku a revize. Splatné vlastníky hledá bez přepisování haldy. Řídké změny opravuje přímo, husté dávky zachovají přesné členství a lokátory a jednou opraví pořadí před koncem ticku. Vše sdílí původní undo hranici.

**Průměr celého příkazu je nižší ve všech 19 scénářích proti oběma kontrolám.** V tomto okně je nižších také všech 190 porovnávaných core/whole P50/P95/P99/MAX/mean statistik vůči v18. Zisky patří celé této iteraci; jednotlivé změny ani CPU cache misses tu nejsou izolovaně změřené.

Experiment `next-v20-01b`; skutečných 19 scénářů a 114 úspěšných čerstvých procesů. Whole-command mean v tabulce je **aritmetický průměr průměrů dvou čerstvých běhů**, vše v ms. Nižší číslo znamená kratší příkaz.

| Scénář | Přijatý v18 (ms) | Původní v20 / physical4 (ms) | v20 (ms) |
|---|---:|---:|---:|
| small-world | 1.4049 | 1.2405 | 1.1046 |
| gameplay-30 | 0.3380 | 0.1614 | 0.1501 |
| gameplay-100 | 1.4797 | 0.9040 | 0.7102 |
| gameplay-192 | 6.1982 | 4.5690 | 3.5337 |
| ultra-64 | 109.9494 | 71.8618 | 66.4786 |
| ultra-64-conditions | 129.5550 | 86.2001 | 81.2492 |
| scale-008 | 0.1013 | 0.0496 | 0.0439 |
| scale-016 | 0.2076 | 0.0933 | 0.0844 |
| scale-032 | 0.4257 | 0.1837 | 0.1661 |
| scale-064 | 0.8983 | 0.3846 | 0.3519 |
| scale-100 | 1.6493 | 0.6267 | 0.5899 |
| scale-150 | 2.4251 | 1.0241 | 0.9204 |
| scale-192 | 3.4009 | 1.2835 | 1.2185 |
| spaces-064-due-1000ms | 1.4930 | 0.6138 | 0.4739 |
| spaces-064-due-500ms | 1.8042 | 0.8434 | 0.6105 |
| spaces-064-due-200ms | 2.7614 | 1.5665 | 0.9825 |
| spaces-064-due-100ms | 4.2895 | 2.7397 | 1.4497 |
| spaces-008-due-100ms | 0.5102 | 0.2952 | 0.1680 |
| spaces-192-due-100ms | 13.7799 | 9.4301 | 5.0246 |

Při růstu z 8 na 192 Boardů / 864 na 20 736 Items (24×) rostl whole mean homogenní série 33.581× / 25.894× / 27.755× v pořadí v18 / původní v20 / nová v20. U všech přidaných timerů splatných každý tick je růst 27.007× / 31.949× / 29.909×. Nová iterace je levnější v každém bodě, ale homogenní relativní růst je proti původní v20 mírně strmější; saturovaný růst se zmírnil a stále převyšuje 24×. Tato konečná řada tedy neprokazuje lineární cenu.

Ve whole P50/P95/P99/MAX/mean je 8 kladných rozdílů vůči oběma kontrolám. Níže je nejvýše pět největších podle absolutního rozdílu v ms; delta kvantilu i MAX je rozdíl průměrů dvou příslušných per-process statistik; **všechna** zhoršení core i whole jsou v diagnostice, žádný běh ani vzorek nebyl vyřazen.

- `gameplay-100` / MAX proti Původní v20 (physical4): +0.8139 ms.
- `scale-192` / P95 proti Původní v20 (physical4): +0.4600 ms.
- `spaces-064-due-200ms` / P50 proti Původní v20 (physical4): +0.4481 ms.
- `scale-032` / P95 proti Původní v20 (physical4): +0.1312 ms.
- `spaces-064-due-100ms` / MAX proti Původní v20 (physical4): +0.1097 ms.

Počty whole volání nad 100 ms za oba běhy: `ultra-64` / Přijatý v18: 88; `ultra-64` / Původní v20 (physical4): 67; `ultra-64` / v20: 55; `ultra-64-conditions` / Přijatý v18: 134; `ultra-64-conditions` / Původní v20 (physical4): 68; `ultra-64-conditions` / v20: 60. Přesné počty pro jednotlivé core i whole běhy jsou v CSV. Pozorované MAX není časová záruka.

![Homogenní růst](../.out/cpp-greenfield/v20-01-harness/presentation/next-v20-01b/population-growth.png)
![Všechny přidané timery due](../.out/cpp-greenfield/v20-01-harness/presentation/next-v20-01b/all-due-growth.png)
![Pevná populace a frekvence](../.out/cpp-greenfield/v20-01-harness/presentation/next-v20-01b/fixed64-frequency.png)

Pořadí každého scénáře je v18 / physical4 / nový / nový / physical4 / v18. Obě srovnání sdílejí stejné dva nové běhy v jednom okně; každá dvojice tvoří ABBA podposloupnost. Normal/scale/density: 350 warmup + 700 měřených kroků, Node26.13.1; Ultra: 20 + 100, Node26.13.0, profile off / sampled. Přímý společný decoder se volí jednou mimo timer; whole zahrnuje native byte call a decode, samostatný snapshot/IPC/render nikoli.

Nový kandidát má skutečný corpus 328/89/22 včetně -0/arity/Node attestation, 4 200 úplných ordered-reply/checkpoint kroků a 4 204 inspectWorld kontrol. Navíc 14 scale parity běhů, 12 density parity + 12 cold auditů po 100 pozorováních a dva Ultra TS/native verify běhy po 120 krocích. Correctness není timing; staré kontroly zůstávají přesnými frozen artefakty, ne novým live zdrojem.

Jde o jednu macOS arm64 konfiguraci a dvě opakování na roli. Žádné pooled kvantily, fit, interval spolehlivosti ani univerzální lineární růst. Empty-timer série měří celý syntetický scheduler stress včetně delších terminal payloadů a změny fused path; ne obyčejnou hustotu drahých těl ani izolovaný heap. Cold due observations nejsou počtem heap operací. Sampling profily sem jako latency nevstupují.

Účastníci:

- Přijatý v18: source `ccbc4f847882d738233efe7e77925080f77db4a46dfe7fdcab0f8c047da62bdf`, native `ed059ca6c713ebb39d72097268dd8202d23ef1aaba944a6fa00692356d77511f`, [proof](../.out/cpp-greenfield/reference-v18/proof.json).
- Původní v20 (physical4): source `51251d565eb279b3838dedbaa333c0c1aa66306d77eaf7ca7fd736406768701f`, native `c3f8b804291b5a30bb6ab8c4128061c70420f4897bdb1c3602e4dd7ebda0e860`, [proof](../.out/cpp-greenfield/candidates/next-read-4/proof.json).
- v20: source `ff7906fc82704b0ae7a7442b9aa60ece74917db1fc02c7fbba74ef81a4b63952`, native `8c0babebb4ec3f1b292b2537e13a14090f5f5b55dcbc4827d018803e9098f06b`, [proof](../.out/cpp-greenfield/candidates/next-v20-01b/proof.json).

[Experiment / přesné vstupy](../.out/cpp-greenfield/v20-01-harness/next-v20-01b/experiment.json) · [Actual timing receipt](../.out/cpp-greenfield/v20-01-harness/next-v20-01b/timing/receipt.json) · [Raw analýza](../.out/cpp-greenfield/v20-01-harness/next-v20-01b/analysis.json) · [Všechny per-run statistiky](../.out/cpp-greenfield/v20-01-harness/presentation/next-v20-01b/per-run.csv) · [Všechna zhoršení](../.out/cpp-greenfield/v20-01-harness/presentation/next-v20-01b/regressions.csv) · [Úplná diagnostika](../.out/cpp-greenfield/v20-01-harness/presentation/next-v20-01b/diagnostics.json)

Gates: [next-v20-01b.corpus](../.out/cpp-greenfield/next-v20-01b.corpus/receipt.json) · [next-v20-01b.correctness](../.out/cpp-greenfield/next-v20-01b.correctness/receipt.json) · [next-v20-01b.inspection](../.out/cpp-greenfield/next-v20-01b.inspection/receipt.json) · [next-v20-01b.scale-correctness](../.out/cpp-greenfield/next-v20-01b.scale-correctness/receipt.json) · [correctness](../.out/cpp-greenfield/work-density/next-v20-01b/correctness/receipt.json) · [ultra-correctness](../.out/cpp-greenfield/v20-01-harness/next-v20-01b/ultra-correctness/receipt.json)

Git uchovává historii jediného tracked reportu `benchmark/engine.md`.

Vývojová validace: skutečný `argc next-format`, `argc next-lint`, `argc next-native-build`, znovu spuštěný přesný staged release runner a `argc next-check --sanitize` prošly. [Release receipt](../.out/cpp-greenfield/next-v20-01b.release-run.json) · [ASan/UBSan log](../.out/cpp-greenfield/v20-01b-sanitize.log) · [Lint log](../.out/cpp-greenfield/v20-01b-lint.log). První lint našel dvě neověřená čtení optional v nových testech; explicitní kontroly je opravily. Předčasný freeze a pokusy s nesprávným Node v preloadu/auditu jsou zachované jako neúspěšné přípravy a nejsou mezi 114 měřeními. Úspěšné opakování používá původní pin Node, testovací podmínky se neuvolnily.

Měřicí okno 2026-11-17 02:22:14–02:36:27 UTC: AC napájení a 80 % baterie před i po; systém nezaznamenal thermal/performance warning. Jde o hraniční pozorování, nikoli důkaz celkové nečinnosti hosta. [Kontext před](../.out/cpp-greenfield/v20-01-harness/next-v20-01b/timing-system.before.json) · [Kontext po](../.out/cpp-greenfield/v20-01-harness/next-v20-01b/timing-system.after.json).

Nezávislé kontroly: [aplikovaný zdroj a opravy lint](../.out/cpp-greenfield/v20-01-actual-source-review.md) · [měřicí runner](../.out/cpp-greenfield/v20-01-harness-source-review.md) · [konkrétní preflight, 83 307 kontrol bez chyby](../.out/cpp-greenfield/v20-01-experiment-preflight-review.md).

[Nezávislé ověření skutečných výsledků a grafů: PASS](../.out/cpp-greenfield/v20-01-results-independent-review.md). V20 je přijatá pro další práci na samostatném enginu.

Řada pokračuje normálně v20, v21, v22. Starší pracovní označení v20-01 a fyzické identifikátory ve frozen důkazech patří přijaté v20; historické binárky, protokol a měření se zpětně nepřejmenovávají. Aktuální úklid sjednocuje zdroj do engine-cpp a celou jeho přenosovou hranici do SKB2. Výše uvedená čísla zůstávají měřením svých přesných frozen artefaktů, nikoli automaticky nového buildu po tomto úklidu.

Úklid v20 a normalizace hranice (2026-11-17): původní implementace C++ je z aktivního zdroje odstraněná, nová řada zůstává jediným `engine-cpp`. Audit v18 nepřinesl další potřebný produkční algoritmus; přenesl chybějící numerické, katalogové, Pattern a směrovací důkazy. Všechen C++ vstup i výstup používá SKB2. Chyby mají jeden explicitní uint32 kód a ploché reference; textové zprávy ani starý formát se nepřenášejí.

Aktuální build prošel 2 483 TS testy, nativními scénáři, ASan/UBSan, lintem a kontrolou závislostí. C++ proti TS: **328 operací / 89 stop / 22 konstruktorových scénářů**, dále **4 200 úplných odpovědí a checkpointů / 4 204 nezávislých kontrol indexů** na čtyřech původních společných světech včetně 31 057 Itemů. Ultra a Conditions prošly po 120 tickách kontrolou živých cest; dalších 120 ticků s agregovaným profilováním zachovalo přesný hash událostí i checkpointu běžného Ultra světa. Přímý Node smoke ověřil odmítnutí platného JSON bez fallbacku, číselné chyby a stabilitu deseti vrácených bufferů. [Aktuální validace a její přesné artefakty](../.out/cpp-greenfield/retire-v18/validation.json) · [Audit a nezávislé review](../.out/cpp-greenfield/retire-v18/cleanup-independent-review.md). Tyto běhy dokazují správnost a integraci; nenahrazují výše uvedené měření latence.
