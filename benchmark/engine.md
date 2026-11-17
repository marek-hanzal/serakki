# Výkon enginu

Historické časy v milisekundách na macOS arm64 / Apple M3 Max. Nižší čas znamená rychlejší příkaz.

**C++ v18 → v20, měření 17. 11. 2026**

Průměr celého příkazu včetně native volání a dekódování odpovědi; aritmetický průměr dvou samostatných běhů pro každou verzi. Snapshot, IPC a render do něj nevstupují. První v20 je stav před stabilním členstvím Boardů a dávkovou údržbou agendy.

| Scénář | v18 (ms) | První v20 (ms) | v20 (ms) |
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

Pořadí běhů každého scénáře: v18 / první v20 / v20 / v20 / první v20 / v18. Běžné světy, scale a density: 350 warmup + 700 měřených kroků, Node 26.13.1. Ultra: 20 + 100, Node 26.13.0. Časy patří přijaté v20 před normalizací přenosu na SKB2.

**Zachovaná zhoršení proti první v20 (ms)**

Rozdíl průměrů dvou per-process statistik; kladný rozdíl znamená pomalejší výsledek. MAX je pozorované maximum.

| Scénář | Hranice | Statistika | Rozdíl (ms) |
|---|---|---|---:|
| gameplay-30 | whole | MAX | +0.0087 |
| gameplay-100 | core | MAX | +0.3025 |
| gameplay-100 | whole | MAX | +0.8139 |
| scale-016 | whole | P95 | +0.0918 |
| scale-032 | core | P95 | +0.0021 |
| scale-032 | whole | P95 | +0.1312 |
| scale-192 | core | P50 | +0.0068 |
| scale-192 | whole | P95 | +0.4600 |
| spaces-064-due-500ms | whole | P50 | +0.0026 |
| spaces-064-due-200ms | core | P50 | +0.4489 |
| spaces-064-due-200ms | whole | P50 | +0.4481 |
| spaces-064-due-100ms | core | MAX | +1.4543 |
| spaces-064-due-100ms | whole | MAX | +0.1097 |

**Růst času při 24× větším světě**

8 → 192 Boardů, 864 → 20 736 Itemů. Násobky whole mean:

| Série | v18 | První v20 | v20 |
|---|---:|---:|---:|
| Homogenní populace | 33.581× | 25.894× | 27.755× |
| Přidané timery splatné každý tick | 27.007× | 31.949× | 29.909× |

**Počty celých příkazů nad 100 ms, součet dvou běhů**

| Scénář | v18 | První v20 | v20 |
|---|---:|---:|---:|
| ultra-64 | 88 | 67 | 55 |
| ultra-64-conditions | 134 | 68 | 60 |

**Původní srovnání C++ V1 / Rust / TS**

Samostatné starší měřicí okno, whole mean / P95 v ms. Rozsahy jsou ze dvou nativních procesů; TS má jeden běh pro každý svět. Každý proces měl 350 warmup + 700 měřených kroků.

| World | C++ index V1 | Native Rust | TS |
| --- | ---: | ---: | ---: |
| Legacy small-world, 64 Spaces | 5.976–6.041 / 12.465–12.657 | 5.757–5.772 / 8.396–8.422 | 25.855 / 41.357 |
| Gameplay, 30 Spaces | 1.103–1.104 / 3.858–3.922 | 1.352–1.422 / 5.562–6.192 | 7.959 / 26.086 |
| Gameplay, 100 Spaces | 7.067–7.173 / 22.564–22.704 | 17.609–17.792 / 61.546–61.645 | 54.243 / 170.842 |
| Stress, 192 Spaces | 63.770–65.817 / 213.502–214.487 | 257.996–261.271 / 771.990–777.426 | 633.928 / 1622.373 |

Git uchovává historii tohoto jediného reportu. Uchováváme čísla; staré implementace, binární reference a archivy běhů jsou odstraněné.
