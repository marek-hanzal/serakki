# Výkon enginu

**Native C++ / WASM C++ — finální měření 18. 11. 2026**

Apple M3 Max, 16 CPU, 48 GiB, macOS arm64; Node 26.13.0. Milisekundy za příkaz, méně je lépe. Každá buňka je průměr dvou samostatných běhů po 350 zahřívacích a 700 měřených krocích. Pořadí native/WASM a WASM/native. Bez Worker IPC, renderu a zápisu save.

Příkaz zahrnuje SKB2 vstup, C++ transakci i dekódování odpovědi. Sloupce se snapshotem navíc obsahují úplný export a dekódování checkpointu; nejde o cenu samotného snapshotu. Kontroly schématu jsou mimo měřený úsek. Startup je oddělený níže.

| Svět | Spaces | Items | Native příkaz (ms) | WASM příkaz (ms) | Native + snapshot (ms) | WASM + snapshot (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | 64 | 11200 | 7.5627 | 11.8599 | 33.2456 | 40.0920 |
| eight-hubs | 64 | 2672 | 1.2489 | 1.9997 | 6.5969 | 7.9409 |
| eight-hubs-away | 64 | 2672 | 1.2212 | 1.9888 | 6.5996 | 7.9307 |
| five-hubs | 64 | 2006 | 0.8889 | 1.4486 | 5.0249 | 5.9999 |
| small-world | 64 | 2152 | 0.9843 | 1.5884 | 5.3874 | 6.4295 |
| small-world-away | 64 | 2152 | 0.9837 | 1.6012 | 5.3429 | 6.4183 |
| dense-192 | 192 | 33600 | 24.4345 | 38.0263 | 103.4882 | 126.2733 |
| gameplay-30 | 30 | 2583 | 0.1353 | 0.2435 | 6.0758 | 6.8364 |
| gameplay-100 | 100 | 9134 | 0.6138 | 1.1021 | 22.1112 | 25.0008 |
| gameplay-192 | 192 | 31057 | 2.9995 | 5.2461 | 86.2880 | 97.5485 |
| scale-008 | 8 | 1400 | 0.9242 | 1.4483 | 4.1072 | 4.9969 |
| scale-016 | 16 | 2800 | 1.8365 | 2.9082 | 8.2966 | 10.0147 |
| scale-032 | 32 | 5600 | 3.7019 | 5.8926 | 16.5201 | 20.1180 |
| scale-064 | 64 | 11200 | 7.5880 | 12.0050 | 33.0670 | 40.2906 |
| scale-096 | 96 | 16800 | 11.6729 | 18.2371 | 50.3933 | 61.1802 |
| scale-128 | 128 | 22400 | 15.7414 | 24.7015 | 68.7145 | 82.6039 |
| scale-192 | 192 | 33600 | 24.2863 | 37.9835 | 103.8290 | 125.7989 |
| ultra-64 | 64 | 15744 | 62.0909 | 101.5659 | 173.3255 | 224.8081 |
| ultra-64-conditions | 64 | 15744 | 75.4214 | 126.7595 | 209.2615 | 274.0965 |

Před měřením prošlo všech 19 světů úplným porovnáním native/WASM po každém z 1050 kroků: 19 950 shodných stavů a pořadí událostí. Oba nezávislé inspectory i následné readonly snapshoty prošly v každém kroku. Všech 152 měřených běhů zachovalo finální hash, vykonanou práci i její rozdělení do bloků. Závěrečná kontrola zdrojů, vstupů a binárek prošla.

Homogenní řada má 175 Itemů na Space (1 400 až 33 600). Její workload se liší od historické řady níže; historická čísla nejsou přímým porovnáním tohoto běhu. Graf: `.out/engine/benchmark/2026-11-18T00-47-09.805Z/scaling-ms.png`.

Naměřené binárky: native `388769d4f6991b3067dcab632b4fedc85dd96c3effa3c6dc2a4736816c41575d`, WASM `86e19b359cfc910cf80fe9aa708058b09fe0c69fd5afed5badd5473fbc978fad`. Zdrojový fingerprint `07cb6d4fd91464b67e147fac285454bf814c4a844d3cf0dc399ec9915cd70a11`.

## Publikace Boardu až po ACK v Electronu

Dne 18. 11. 2026 jsme na Apple M3 Max porovnali commit `92ffd8ad0` s verzí, která na cestě C++ → Worker → renderer důvěřuje obsahu Boardu. Obě verze použily Electron 45.2.3, stejný nativní addon (`f368d4a9d0334dbdea9523a26484b10b667ac5b11ee63a1145d742a152e465bd`) a stejné uložené výchozí světy.

Stopky v utility procesu běžely od začátku čtení nativní projekce do návratu z obsluhy odpovídajícího ACK. Interval zahrnuje dekódování SKB2, sestavení snímku nebo delty, přenos přes MessagePort, aplikaci do cache skutečného rendereru a zpáteční cestu potvrzení. Čekání na publikační limit 30 Hz předchází začátku měření. Skryté okno nevykresluje scénu.

Časy v ms před změnou → po změně. Každý údaj je medián dané statistiky ze čtyř procesů pro příslušnou verzi. Pořadí A/B se mezi páry střídalo. Každý proces měl na scénář 16 zahřívacích a 48 měřených publikací.

| Aktéři na Boardu | Publikace | Průměr | P50 | P95 |
| ---: | --- | ---: | ---: | ---: |
| 3 | Pouze čas | 1,374 → 1,359 | 1,368 → 1,367 | 2,028 → 2,082 |
| 3 | Vložení jednoho aktéra | 1,615 → 1,606 | 1,638 → 1,612 | 2,135 → 2,098 |
| 3 | Odebrání jednoho aktéra | 1,695 → 1,643 | 1,712 → 1,677 | 2,345 → 2,243 |
| 3 | Výměna celého Boardu | 1,576 → 1,468 | 1,596 → 1,493 | 2,298 → 2,189 |
| 220 | Pouze čas | 2,009 → 1,552 | 2,015 → 1,557 | 2,819 → 2,175 |
| 220 | Vložení jednoho aktéra | 2,444 → 1,873 | 2,368 → 1,879 | 3,762 → 2,644 |
| 220 | Odebrání jednoho aktéra | 3,049 → 2,324 | 2,925 → 2,219 | 4,952 → 3,042 |
| 220 | Výměna celého Boardu | 3,676 → 2,158 | 3,665 → 2,177 | 4,946 → 2,890 |
| 576 | Pouze čas | 2,964 → 1,907 | 2,896 → 1,797 | 4,274 → 2,863 |
| 576 | Vložení jednoho aktéra | 3,448 → 2,149 | 3,252 → 2,064 | 4,810 → 2,962 |
| 576 | Odebrání jednoho aktéra | 4,305 → 3,211 | 4,204 → 3,180 | 5,799 → 4,396 |
| 576 | Výměna celého Boardu | 7,418 → 3,161 | 7,349 → 3,021 | 9,225 → 4,682 |

Při změně času zůstává Board v cache rendereru. Výměnu vyvolal přechod mezi dvěma stejně obsazenými Spaces. Změna jednoho aktéra prošla jako delta s jediným ID. Obě verze měly shodný aplikovaný stav, posloupnost potvrzených publikací a konečný checkpoint.

U tří aktérů stoupl P95 samotného času v první sérii o 0,054 ms. Proto následovalo samostatné potvrzení se šesti páry, 24 zahřívacími a 96 měřenými publikacemi na proces a scénář.

| Potvrzení pro 3 aktéry | Průměr v ms | P50 v ms | P95 v ms |
| --- | ---: | ---: | ---: |
| Pouze čas | 1,573 → 1,452 | 1,531 → 1,464 | 2,328 → 2,004 |
| Výměna celého Boardu | 1,740 → 1,572 | 1,712 → 1,536 | 2,569 → 2,115 |

P95 času byl nižší ve všech šesti párech. U výměny celého malého Boardu se jednotlivá maxima rozcházela. Jejich medián vzrostl z 3,522 na 4,125 ms. Při 96 vzorcích je výběrový P99 každého procesu současně jeho maximum. P99 ze všech 576 výměn na verzi vyšel 3,493 → 3,304 ms.

## Publikace Detailu až po ACK v Electronu

Měření z 18. 11. 2026 porovnává commit `497b9310b` s verzí, která důvěřuje obsahu publikovaného Detailu ve Workeru i rendereru. Obě verze běžely na Apple M3 Max v Electronu 45.2.3 se stejným nativním addonem `f368d4a9d0334dbdea9523a26484b10b667ac5b11ee63a1145d742a152e465bd`. Stopky běžely od začátku čtení nativní projekce do přijetí a zpracování odpovídajícího ACK v utility procesu. Renderer před ACK aplikoval zprávu do cache. Čekání na publikační limit 30 Hz a kreslení scény jsou mimo měřený úsek.

Board byl odhlášený. Tick posunul běžící výrobu o 100 ms. Přepnutí změnilo sledovaný předmět mezi dvěma stroji s vlastním zaplaceným Jobem. Malý Detail měl jednu výrobní linku, jeden vstup a jeden Counter. Bohatý měl 24 linek, 70 vstupů, pět Counterů a sedm textů nápovědy svázaných s konkrétní podmínkou.

Časy v ms před změnou → po změně. Průměr zahrnuje všech 256 měření na verzi a scénář. P50 a P95 jsou mediány příslušných percentilů ze čtyř samostatných procesů. Pořadí A/B se mezi páry střídalo. Každý proces měl na scénář 16 zahřívacích a 64 měřených publikací.

| Detail | Publikace | Průměr | P50 | P95 |
| --- | --- | ---: | ---: | ---: |
| 1 linka | Tick běžící výroby | 1,771 → 1,534 | 1,749 → 1,526 | 2,271 → 2,263 |
| 1 linka | Přepnutí sledovaného předmětu | 1,808 → 2,572 | 1,782 → 1,612 | 2,454 → 2,289 |
| 24 linek | Tick běžící výroby | 2,760 → 2,175 | 2,726 → 2,143 | 3,591 → 2,896 |
| 24 linek | Přepnutí sledovaného předmětu | 2,814 → 2,219 | 2,683 → 2,220 | 3,669 → 2,907 |

Všech 2 048 měřených publikací dostalo odpovídající ACK. Obě verze se shodly na úplném aplikovaném Detailu po každé publikaci, pořadí potvrzení, konečném stavu klienta i checkpointu enginu.

Při přepnutí malého Detailu měl jeden proces nové verze tři pomalé publikace (22,7, 62,7 a 165,1 ms). Ve všech třech případech trvala příprava rámce ve Workeru do volání `postMessage` méně než 0,4 ms. Tyto tři vzorky zvýšily průměr celé série na 2,572 ms a její P99 z 3,274 na 22,699 ms. Příčina prodlev nebyla určena. V dalších dvou párech se stejnými binárkami a 128 měřeními na verzi a scénář trvalo přepnutí v průměru 1,731 → 1,338 ms a P99 vyšel 3,195 → 2,403 ms. V této sérii se žádný ACK nezdržel nad 10 ms. Shoda stavů a potvrzení prošla i v dalších 512 měřených publikacích.

## Publikace interakcí a kosmetických hintů až po ACK v Electronu

Dne 18. 11. 2026 jsme na Apple M3 Max v Electronu 45.2.3 porovnali commit `ace12fed1` s verzí, ve které Worker a renderer přijímají obsah interakce a hintů bez opakované validace jednotlivých prvků. Obě verze použily stejný nativní addon `f368d4a9d0334dbdea9523a26484b10b667ac5b11ee63a1145d742a152e465bd`. Čas začíná před čtením projekce z C++ a končí po zpracování ACK ve Workeru, jakmile renderer aplikoval zprávu do cache a vrátil potvrzení přes soukromý MessagePort. Publikační limit 30 Hz předchází začátku měření. Okno během měření nekreslí scénu.

U aktivního přetažení se střídalo obsazené a prázdné cílové políčko. V jednoduchém režimu vznikal náhled interakce nebo přesunu se 2 či 192 skutečnými kandidáty. Board a Detail byly odhlášené. U hintů byl Board přihlášený. Spuštění výroby spotřebovalo 1 nebo 48 předmětů a následující tick umístil stejný počet výrobků. Každá z těchto operací přidala dvě zvukové události, celkem tedy 3 nebo 50 hintů na aktualizaci.

Časy v ms před změnou → po změně. Každý řádek zahrnuje obě střídající se operace stejným dílem. Ve čtyřech párech samostatných procesů se střídalo pořadí A/B. Po 12 zahřívacích publikacích na operaci následovalo 48 měřených. Průměr zahrnuje všech 384 vzorků na verzi a řádek. P50 a P95 jsou mediány příslušných procesních percentilů.

| Publikace | Průměr | P50 | P95 |
| --- | ---: | ---: | ---: |
| Náhled přetažení, 2 kandidáti | 1,587 → 1,710 | 1,612 → 1,631 | 2,378 → 2,723 |
| Náhled přetažení, 192 kandidátů | 1,788 → 1,687 | 1,665 → 1,554 | 3,226 → 2,924 |
| Výroba, 3 hinty | 1,763 → 1,593 | 1,712 → 1,628 | 2,683 → 2,208 |
| Výroba, 50 hintů | 2,833 → 2,286 | 2,791 → 2,212 | 4,342 → 3,452 |

Při 50 hintech vyšla spotřeba materiálu na P50 2,173 → 1,918 ms a umístění výrobků včetně jejich původu, vzhledu a pozice na 3,202 → 2,390 ms. Všechny čtyři páry v obou operacích zrychlily na P50 i P95. U všech 3 072 měřených ACK se verze shodly na aplikovaném stavu, pořadí kandidátů a hintů, posloupnosti potvrzení a konečném checkpointu.

Náhled se dvěma kandidáty měl v první sérii vyšší průměr i P95. Ve dvou dalších párech se stejnými binárkami (16 zahřívacích a 64 měřených publikací na operaci a proces) vyšel průměr 1,572 → 1,388 ms a medián procesních P95 2,743 → 2,556 ms. Při sloučení všech 640 vzorků na verzi z obou sérií byl průměr prakticky stejný (1,5811 → 1,5813 ms), P50 vyšel 1,554 → 1,578 ms a P95 2,445 → 2,656 ms. Ani v této velikosti žádný měřený vzorek nepřesáhl 10 ms. Dalších 512 měřených publikací prošlo stejnou kontrolou obsahu a ACK.

## Rezervace indexu při obnově nativního Worldu

Dne 18. 11. 2026 jsme na Apple M3 Max (macOS arm64, Node 26.13.0, LLVM 23.1.5, release s ThinLTO) porovnali commit `46c9f7a70` s rezervací indexu při importu. Obě verze dostaly stejné bajty konstruktoru SKB2 pro checkpoint `gameplay-30` s 30 místnostmi, 2 583 Itemy a 30 Joby (SHA-256 vstupu `0af9ce267274fb48d4021d455e07201187a3c6f3b04cab60ad70bc9049328735`).

Pořadí verzí se střídalo ve 24 párech samostatných procesů. Čas obnovy zahrnuje celé volání nativního konstruktoru včetně přijetí konfigurace a checkpointu. Diagnostiku stránek jsme četli po návratu. Každý proces obnovil stejný checkpoint 12× na zahřátí a 64× pro měření. Samostatný běh běžného příkazu `gameplay-30` použil 350 zahřívacích a 700 měřených ticků na proces. Časy v tabulce jsou v ms ze všech měřených vzorků.

| Měření | Vzorky | Průměr | P50 | P95 | P99 | Maximum | Nad 100 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Obnova před | 1 536 | 2,5727 | 2,5503 | 2,7338 | 3,0293 | 3,3033 | 0 |
| Obnova po | 1 536 | 2,4949 | 2,4807 | 2,6271 | 2,6996 | 2,8955 | 0 |
| Tick před | 16 800 | 0,13532 | 0,10042 | 0,78050 | 0,95746 | 1,85479 | 0 |
| Tick po | 16 800 | 0,13482 | 0,10021 | 0,78337 | 0,93392 | 1,73992 | 0 |

Po každé obnově klesl počet stránek Worldu (`pages.current` i `pages.live`) z 1 503 na 1 439, tedy o 64 (4,26 %). Prázdný checkpoint držel v obou verzích jednu stránku. Průměrná obnova byla rychlejší ve všech 24 párech, celkově o 3,02 %. Průměr ticku se změnil o −0,5 µs a P95 o +2,9 µs. Obě verze obnovily přesný vstupní checkpoint, prošly inspektorem Worldu a po 1 050 krocích měly shodný výsledný hash i rozložení práce ve všech 14 měřených blocích.

## Kontrola vlastníka intervalu v nativním ticku

Dne 18. 11. 2026 jsme na Apple M3 Max (macOS arm64, Node 26.13.0, LLVM 23.1.5, release s ThinLTO) porovnali commit `b609b7db2` s přímou kontrolou slotu a generace před zpracováním vlastníka a před každým pulzem. V obou verzích dostal každý scénář stejný výchozí checkpoint. Každý proces provedl 350 zahřívacích a 700 měřených kroků. Pořadí verzí se mezi páry střídalo.

Časy v ms zahrnují jeden příkaz `simulation.advance` přes nativní SKB2 včetně zakódování vstupu a dekódování odpovědi. Inspektor a kontrola checkpointu běžely mimo stopky. Tabulka slučuje 12 párů pro `gameplay-30` (2 583 Itemů) a dva páry pro `ultra-64-conditions` (15 744 Itemů).

| Scénář | Verze | Ticky | Průměr | P50 | P95 | P99 | Maximum | Nad 100 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| gameplay-30 | Před | 8 400 | 0,13528 | 0,10067 | 0,78467 | 0,92704 | 1,76129 | 0 |
| gameplay-30 | Po | 8 400 | 0,13265 | 0,09896 | 0,73721 | 0,93429 | 1,74642 | 0 |
| ultra-64-conditions | Před | 1 400 | 76,51 | 70,65 | 155,07 | 165,53 | 181,96 | 421 |
| ultra-64-conditions | Po | 1 400 | 75,60 | 69,65 | 153,75 | 167,25 | 179,34 | 420 |

Průměr samotného C++ jádra na `gameplay-30` klesl z 0,10626 na 0,10274 ms a na Ultra z 64,62 na 63,35 ms. Všechny běhy stejného scénáře měly shodný konečný checkpoint a shodné počty pohybů, interakcí, Jobů a zásahů ve všech 14 měřených blocích.

Na Ultra se průměr celého příkazu v prvním páru změnil o +0,80 ms a ve druhém o −2,62 ms. V doplňkovém páru jsme proto oba procesy střídali po 50 měřených krocích. V každém bloku se obrátilo pořadí verzí a čekání mezi bloky proběhlo mimo stopky. Vstup, benchmark a počty kroků zůstaly stejné.

| Ultra se střídáním po blocích | Ticky | Průměr | P50 | P95 | P99 | Maximum | Nad 100 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Před | 700 | 75,11 | 69,49 | 152,58 | 165,40 | 176,67 | 210 |
| Po | 700 | 75,42 | 70,34 | 153,97 | 164,80 | 174,89 | 210 |

Při střídání po blocích byl celý příkaz v průměru o 0,31 ms pomalejší (+0,41 %) a samotné jádro o 0,16 ms rychlejší (63,03 → 62,86 ms). Nová verze měla rychlejší celý příkaz v 6 ze 14 bloků. U celého ticku na Ultra měření neukazují stálý směr změny.

## Pořadí `atmosphereBySpace` v nativním snapshotu

Dne 18. 11. 2026 jsme na Apple M3 Max (macOS arm64 27.0.1, Node 26.13.0, LLVM 23.1.5, release s ThinLTO) porovnali `73e769316` se zápisem v pořadí Worldu. Oběma verzím jsme předali stejné bajty konstruktoru SKB2. Stopky běžely od zavolání `NativeEngine.snapshot()` po návrat `Uint8Array` včetně kopie do paměti JavaScriptu. Obnova checkpointu, dekódování a kontrola bajtů proběhly mimo měření.

První svět měl ve všech variantách 512 místností, 2 Itemy a 1 Job. Měnila se jen mapa přepisů atmosféry. Druhý svět vycházel z `gameplay-30` s 30 místnostmi, 2 583 Itemy a 30 Joby. V 16 párech samostatných procesů jsme střídali pořadí verzí. Každá verze a varianta měla v každém procesu 64 zahřívacích a 256 měřených volání, celkem 4 096 vzorků na buňku. Tabulka uvádí **před → po v µs**. Žádné volání nepřekročilo 100 ms.

| Svět | Přepisy | Průměr | Změna průměru | P50 | P95 | P99 | Maximum |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 512 místností | pole vynecháno | 59,44 → 55,46 | −6,7 % | 57,38 → 52,92 | 73,21 → 68,04 | 80,04 → 73,29 | 217,75 → 170,12 |
| 512 místností | 0 (`{}`) | 59,67 → 55,20 | −7,5 % | 56,83 → 52,71 | 72,50 → 67,83 | 83,17 → 73,79 | 1 859,79 → 145,00 |
| 512 místností | 1 | 59,44 → 55,93 | −5,9 % | 57,71 → 54,71 | 71,92 → 67,71 | 78,96 → 73,42 | 165,92 → 128,04 |
| 512 místností | 8 | 60,68 → 56,75 | −6,5 % | 58,21 → 54,33 | 74,71 → 69,67 | 85,88 → 75,88 | 182,42 → 111,33 |
| 512 místností | 64 | 68,58 → 63,60 | −7,3 % | 66,79 → 61,04 | 82,71 → 77,83 | 96,88 → 84,62 | 173,83 → 193,83 |
| 512 místností | 256 | 92,99 → 87,85 | −5,5 % | 90,96 → 85,25 | 109,83 → 103,96 | 121,50 → 113,21 | 195,92 → 192,17 |
| 512 místností | 512 | 124,68 → 118,44 | −5,0 % | 121,96 → 115,54 | 144,88 → 138,83 | 157,46 → 151,38 | 314,21 → 264,42 |
| gameplay-30 | 0 (`{}`) | 1 033,05 → 963,86 | −6,7 % | 1 031,21 → 961,75 | 1 116,58 → 1 041,58 | 1 172,96 → 1 095,50 | 1 830,21 → 1 530,25 |
| gameplay-30 | 30 | 1 035,93 → 964,27 | −6,9 % | 1 032,92 → 961,79 | 1 124,79 → 1 037,46 | 1 173,75 → 1 090,29 | 2 078,96 → 1 801,75 |

V doplňkovém měření jsme v každém ze 16 procesů načetli obě verze a střídali je po 32 voláních. Průměr opět klesl ve všech devíti variantách, při 512 přepisech o 4,3 % a na `gameplay-30` s 30 přepisy o 7,0 %. Zrychlily i checkpointy s vynechanou nebo prázdnou mapou. Měření tedy ukazuje přínos pro celý snapshot v tomto sestavení, samostatnou cenu řazení z něj určit nelze.

Všech devět checkpointů dalo před a po změně bajtově shodný `snapshot()`, `checkpoint.save` i odpověď `studio.inspectState`. Ověřili jsme také vynechané pole proti explicitnímu `{}` a přímo v bajtech pořadí klíčů. ID do 4 294 967 294 byla číselně vzestupně, ID od 4 294 967 295 v pořadí vložení, včetně 9 007 199 254 740 991. Po smazání a opětovném vložení za běhu se malé ID vrátilo na číselnou pozici a velké ID se přesunulo na konec. Obě verze vrátily shodné bajty ve všech pěti kontrolovaných stavech této sekvence.

## Nativní dotaz `studio.instances` na gameplay-30

Na Apple M3 Max (macOS arm64 27.0.1, Node 26.13.0, LLVM 23.1.5, release s ThinLTO) jsme 18. 11. 2026 porovnali `70b5517ef` s verzí, která vyhledává zadaná ID přes `find_item` a při výběru místnosti čte její seznam. Obě verze obnovily stejný checkpoint s 30 místnostmi, 2 583 Itemy a 30 Joby. SHA-256 vstupu SKB2 byl `0af9ce267274fb48d4021d455e07201187a3c6f3b04cab60ad70bc9049328735`.

Měření zahrnuje celé volání `NativeEngine.query()` od předání připravených bajtů SKB2 po návrat odpovědi v paměti JavaScriptu. Obnova, JS kódování dotazu, dekódování a porovnání odpovědí proběhly mimo stopky. V každém ze 16 procesů jsme střídali verze po blocích 64 dotazů. Každá verze měla pro každý dotaz v procesu 128 zahřívacích a 512 měřených volání, celkem 8 192 měřených volání na verzi a dotaz. Časy jsou **před → po v µs**. Žádné volání nepřekročilo 100 ms.

| Dotaz | Řádky | Odpověď (B) | Průměr | Změna průměru | P50 | P95 | P99 | Maximum |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Jedno živé ID | 1 | 275 | 65,94 → 1,45 | −97,8 % | 65,79 → 1,25 | 75,29 → 1,71 | 86,00 → 4,92 | 340,46 → 145,92 |
| 64 živých ID napříč světem v opačném pořadí | 64 | 12 006 | 102,87 → 25,30 | −75,4 % | 101,75 → 24,71 | 116,71 → 29,75 | 126,50 → 38,71 | 234,54 → 80,96 |
| Místnost 1 | 186 | 34 119 | 147,07 → 57,51 | −60,9 % | 146,08 → 56,21 | 163,83 → 66,25 | 175,50 → 74,04 | 295,88 → 209,58 |
| Celý svět | 2 583 | 477 397 | 804,43 → 800,58 | −0,5 % | 798,12 → 794,50 | 867,50 → 864,33 | 910,50 → 910,62 | 1 049,33 → 2 830,62 |

U všech tří filtrovaných dotazů klesl průměr v každém ze 16 procesů. U celého světa se průměr změnil o −3,85 µs a P99 o +0,12 µs. Nejdelší jednotlivé volání po změně trvalo 2,83 ms.

Šestnáct kombinací filtrů jsme ověřili na původním checkpointu i na checkpointu s obráceným pořadím Itemů. Všech 32 odpovědí bylo bajtově shodných a jejich obsah odpovídal řádkům vybraným nezávisle z checkpointu. Kontrola zahrnula pořadí výsledků, duplicity, 200 požadovaných ID, průnik filtrů a chybějící místnost. `missingItemIds` obsahovalo pouze neexistující Itemy, každé ID jednou v pořadí prvního požadavku. Další čtyři odpovědi se shodly po přesunu Itemu 2 z místnosti 1 do místnosti 376. Přesunutý Item byl v cílové místnosti první podle pořadí Worldu.

## Pojmenované tagy SKB2 na gameplay-30

Na Apple M3 Max (macOS arm64 27.0.1, Node 26.13.0, LLVM 23.1.5, release s ThinLTO) jsme 18. 11. 2026 porovnali `3ad21e50f` s explicitními tagy v C++ i ve Workeru. Původní i upravený kodek jsme měřili s odpovídajícím nativním addonem na stejném checkpointu `gameplay-30`. Ve 12 párech samostatných procesů se střídalo pořadí verzí. Každý proces provedl 350 zahřívacích a 700 měřených ticků. Časy v ms zahrnují zakódování požadavku, celé nativní volání i dekódování odpovědi.

| Verze | Ticky | Průměr | P50 | P95 | P99 | Maximum | Nad 100 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Před | 8 400 | 0,13447 | 0,10029 | 0,78504 | 0,94375 | 1,87371 | 0 |
| Po | 8 400 | 0,13443 | 0,10013 | 0,76292 | 0,94462 | 1,70654 | 0 |

Průměr se změnil o −0,04 µs. Všechny běhy skončily stejným checkpointem a ve všech 14 blocích provedly shodnou práci. V samostatné kontrole jsme porovnali 1 371 nativních odpovědí přímo po bajtech, včetně 330 odpovědí na příkaz a všech 14 druhů událostí. Shodovaly se i vstupy zakódované oběma verzemi Workeru.

## Číselné kódy operací Worker–C++ na gameplay-30

Na Apple M3 Max (macOS arm64 27.0.1, Node 26.13.0, LLVM 23.1.5, release s ThinLTO) jsme 18. 11. 2026 porovnali řetězcové `op` z `5ec2b6a9d` s číselným kontraktem. Oba addony dostaly totožný vstup `gameplay-30` s 30 místnostmi, 2 583 Itemy a 30 Joby. Každý tick provedl jeden krok `simulation.advance` a bezprostředně potom `publication.context`. Časy zahrnují zakódování obou požadavků, volání přes Node-API a dekódování a načtení obou odpovědí schématy Workeru. Pořadí verzí se střídalo ve 12 párech samostatných procesů. Každý proces provedl 350 zahřívacích a 700 měřených ticků.

| Požadavek | Před (B) | Po (B) | Průměr před (µs) | Průměr po (µs) |
| --- | ---: | ---: | ---: | ---: |
| `simulation.advance` | 73 | 59 | 143,33 | 141,19 |
| `publication.context` | 56 | 41 | 10,75 | 10,15 |
| Celkem za tick | 129 | 100 | 154,07 | 151,34 |

| Celý tick (µs) | Ticky | P50 | P95 | P99 | Maximum |
| --- | ---: | ---: | ---: | ---: | ---: |
| Před | 8 400 | 108,79 | 792,88 | 1 158,83 | 2 802,83 |
| Po | 8 400 | 108,21 | 790,50 | 1 114,00 | 2 147,67 |

Úspora na vstupu je přesně 29 B za tick (22,5 %). Průměr celého volání klesl o 2,73 µs. V 8 z 12 párů byla číselná verze rychlejší a medián párové změny průměru byl −1,68 µs.

Při samostatném přehrání všech 1 050 ticků jsme přímo po bajtech porovnali všech 2 100 odpovědí na příkaz a dotaz. Každý měřený proces skončil se shodným hashem odpovědí i konečného checkpointu. Dalších 1 371 odpovědí se shodovalo v korpusu 89 scénářů s doplňkovým odmítnutím a prohozením Itemů, včetně všech 14 druhů událostí. Doplňkový průchod na `gameplay-30` ověřil 17 odpovědí a výsledný snapshot. Společně tyto kontroly pokryly všech 38 kódů příkazů, dotazů a řídicích operací.

## Číselné důvody odmítnutí dropu na gameplay-30

Na Apple M3 Max (macOS arm64 27.0.1, Node 26.13.0, LLVM 23.1.5, release s ThinLTO) jsme 18. 11. 2026 porovnali `a7e06491a` s číselným `DropRejectedReason`. Obě verze dostaly bajtově stejný vstup `gameplay-30` (SHA-256 `0af9ce267274fb48d4021d455e07201187a3c6f3b04cab60ad70bc9049328735`). Na živém nativním Worldu jsme přes produkční Worker volali `interaction.execute` se sémantickou i přesnou referencí. Odmítnutí vyvolalo obsazené pole, cíl držený jinou interakcí, zastaralá poloha zdroje nebo cíle a pokus přesunout Item do jiné místnosti.

| Důvod | Kód | Odpověď před (B) | Po (B) | Průměr volání před (µs) | Po (µs) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `occupied` | 1 | 93 | 89 | 27,83 | 27,52 |
| `blocked` | 2 | 117 | 114 | 29,11 | 28,91 |
| `stale-source` | 3 | 122 | 114 | 28,78 | 29,08 |
| `stale-target` | 4 | 122 | 114 | 28,82 | 28,69 |
| `invalid-target` | 5 | 99 | 89 | 27,80 | 27,65 |

Velikost je celá nativní odpověď na drop. V obou režimech se změnily výhradně bajty hodnoty `reason`. Tři scénáře s pozorovaným cílovým Itemem nesou také `targetItemId`. Navazující odpověď `publication.context` měla vždy 421 B a byla bajtově shodná. Veřejné výsledky všech deseti kombinací byly před a po totožné. Příkaz `move` ve Studiu vypsal všech pět původních názvů v chybové hlášce. Dvě po sobě jdoucí aktivní přetažení na obsazené pole vrátila `occupied` a umožnila znovu uchopit stejný Item. Drop na vlastní pole dál vracel `ignored / same-location`.

Čas začíná voláním Workeru a končí vrácením pojmenovaného výsledku. Zahrnuje zakódování požadavků, obě volání přes Node-API včetně `publication.context` a čtení odpovědí ve Workeru. Renderer a IPC jsou mimo měřený úsek. Ve 12 párech samostatných procesů jsme střídali pořadí verzí. Každý proces provedl pro každou z deseti kombinací 600 zahřívacích a 1 800 měřených dropů v rotujícím pořadí.

| Celé volání (µs) | Dropů | Průměr | P50 | P95 | P99 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Před | 216 000 | 28,47 | 24,04 | 49,92 | 101,29 |
| Po | 216 000 | 28,37 | 24,00 | 52,29 | 97,38 |

Úspora činí 3–10 B na odmítnutí. Průměr se změnil o −0,10 µs a P95 o +2,38 µs. Medián párové změny průměru byl +0,37 µs. Měření neukázalo soustavné zrychlení.

## Společné kódy náhledu a výsledku dropu na gameplay-30

Dne 18. 11. 2026 jsme na Apple M3 Max (macOS arm64 27.0.1, Node 26.13.0, LLVM 23.1.5, release s ThinLTO) porovnali `c4cefe03a` s číselným `DropKind`. Obě verze otevřely stejný vstup `gameplay-30` (SHA-256 `0af9ce267274fb48d4021d455e07201187a3c6f3b04cab60ad70bc9049328735`). C++ zapisuje náhled jako samotný kód, případně `null` bez cíle. U výsledku zapisuje stejný kód do pole `kind`. Worker na obou místech doplní veřejný název.

| Druh | Kód | Nativní náhled před → po (B) | Nativní výsledek před → po (B) | Průměr volání s výsledkem před → po (µs) |
| --- | ---: | ---: | ---: | ---: |
| `move` | 1 | 406 → 393 | 326 → 326 | 29,14 → 29,76 |
| `swap` | 2 | 406 → 393 | 568 → 568 | 33,00 → 33,57 |
| `interaction` | 3 | 413 → 393 | 889 → 882 | 37,12 → 37,72 |
| `ignored` | 4 | 409 → 393 | 179 → 176 | 28,28 → 28,87 |
| `reject` | 5 | 408 → 393 | 89 → 87 | 26,09 → 26,81 |

Velikosti zahrnují celou odpověď SKB2 na čtení projekce nebo provedení dropu. Náhled ušetřil 13–20 B. Ve výsledku mají čtyřpísmenná jména i číslo shodně 9 B včetně tagu. Všech pět výsledků dohromady ušetřilo 12 B.

Pro měření výsledků jsme přesouvali Item 2 na volné pole a zpět, prohazovali Itemy 4 a 8 a Itemem 12 střídavě spouštěli dvě autorské interakce. Vlastní pole dalo `ignored / same-location` a očekávání prázdného pole na pozici Itemu 10 dalo `reject / occupied`. Stopky běžely od volání produkčního Workeru do vrácení pojmenovaného výsledku, včetně zakódování, provedení příkazu a načtení `publication.context`. Ve 12 párech samostatných procesů se střídalo pořadí verzí. Každý proces provedl pro každou kombinaci druhu a reference (sémantická nebo přesná) 300 zahřívacích a 1 000 měřených dropů.

| Celé volání Workeru (µs) | Vzorků | Průměr | P50 | P95 | P99 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Před | 120 000 | 30,73 | 28,63 | 40,50 | 66,92 |
| Po | 120 000 | 31,35 | 29,54 | 41,00 | 58,25 |

Průměr výsledku stoupl o 0,62 µs (2,0 %). Nová verze byla pomalejší v 10 z 12 párů, medián párové změny průměru byl +0,34 µs. Všech 20 samostatně porovnaných nativních výsledků se lišilo výhradně bajty `kind`. Veřejné výsledky, odpovídající 421B rámce `publication.context` i konečné checkpointy se shodovaly. Příkaz `move` ve Studiu vypsal stejné čtyři úspěšné výsledky a při odmítnutí přesunu do jiné místnosti stejnou chybu `Move rejected: invalid-target.`

Náhled jsme měřili v Electronu 45.2.3 při aktivním přetažení Itemu 12. Po každé změně cíle začaly stopky v utility procesu vstupem do čtení nativní projekce. Skončily návratem z obsluhy příslušného ACK poté, co renderer převzal publikaci přes MessagePort a aplikoval ji do cache. Board a Detail byly odhlášené, asistence vypnutá. Čekání na publikační limit 30 Hz a kreslení scény jsou mimo měření.

| Náhled až po ACK (µs) | Průměr před → po | P50 před → po | P95 před → po |
| --- | ---: | ---: | ---: |
| `move` | 696 → 692 | 643 → 655 | 1 066 → 1 012 |
| `swap` | 709 → 689 | 627 → 640 | 1 114 → 1 190 |
| `interaction` | 708 → 685 | 633 → 651 | 1 067 → 995 |
| `ignored` | 739 → 753 | 642 → 650 | 1 244 → 1 153 |
| `reject` | 740 → 712 | 651 → 652 | 1 156 → 1 078 |
| Všechny druhy | 718 → 706 | 636 → 646 | 1 039 → 1 072 |

Ve čtyřech párech procesů se střídalo pořadí verzí. Každý proces provedl pro každý druh 12 zahřívacích a 48 měřených publikací, celkem 960 měřených ACK na verzi. P50 a P95 jsou mediány příslušných procesních percentilů. Průměr přes všechny vzorky klesl o 12 µs, ve třech ze čtyř párů ale stoupl. Párové rozdíly byly +44, +51, −163 a +19 µs. Soustavné zrychlení náhledu se tedy neprokázalo. Všech 1 920 měřených publikací dostalo svůj ACK do 10 ms. Shodovaly se celé veřejné rámce včetně pořadí a ID i historie stavů aplikovaných do cache. U všech pěti nativních odpovědí se změnily výhradně bajty hodnoty `preview`.

## Číselný výsledek aktivace Itemu na gameplay-30

Dne 18. 11. 2026 jsme na Apple M3 Max (macOS arm64 27.0.1, Node 26.13.0, LLVM 23.1.5, release s ThinLTO) porovnali `e826ab763` s číselným `ActivationResult`. Obě verze obnovily tentýž checkpoint s 30 místnostmi, 2 583 Itemy a 30 Joby. V původním katalogu mají všechny definice Itemu `trigger: open`. Proto jsme měřili dvě série. První použila přesný původní vstup pro `open-detail` a `stale`. Ve druhé jsme v obou verzích změnili jediný trigger Itemu UID 106 z `open` na `action`, aby šlo na stejném checkpointu měřit i zahájení produkce. SHA-256 konstrukčního vstupu byl `0af9ce267274fb48d4021d455e07201187a3c6f3b04cab60ad70bc9049328735` pro původní a `261df97233f396d1a385653f954d0c6c9f2b2d8cadeebb10db112bd6e90dcc00` pro upravený katalog.

Aktivace Itemu 2 vrátila `open-detail`. Item 38 vrátil `accepted` a založil jeden Job pro recept 109. Použití původní reference na Item 4 po přesunu z (3, 16) na (2, 0) vrátilo `stale`. Při kontrole obou původů požadavku (`board` a `tool`) se ve všech deseti párech příkazových odpovědí lišila jen zakódovaná hodnota výsledku. Požadavky, události, odpovídající 421B rámce `publication.context` a checkpointy po příkazech byly shodné. `open-detail` a `stale` zachovaly stav světa.

| Veřejný výsledek | Kód | Nativní odpověď před → po (B) | Původní katalog, průměr před → po (µs) | Katalog s jedním triggerem `action`, průměr před → po (µs) |
| --- | ---: | ---: | ---: | ---: |
| `open-detail` | 1 | 43 → 36 | 21,28 → 18,70 | 20,93 → 18,03 |
| `accepted` | 2 | 73 → 69 | — | 22,54 → 19,52 |
| `stale` | 3 | 37 → 36 | 21,16 → 18,56 | 21,50 → 18,82 |

Každá série měla 12 párů samostatných procesů se střídavým pořadím verzí. Proces provedl pro každý dosažitelný výsledek 500 zahřívacích a 2 000 měřených aktivací z Boardu v rotujícím pořadí. Stopky běžely od zavolání produkčního Workeru do vrácení pojmenovaného výsledku, včetně zakódování požadavků, obou volání přes Node-API a dekódování a zpracování obou odpovědí. Přemístění Itemu a uvolnění linky zrušením původního Jobu proběhlo před měřením. Po každém `accepted` jsme mimo stopky načetli nový Job a zrušili ho. Ve zvláštním průchodu obdržel společný klient hry a Studia přes MessageChannel ve všech třech případech stejné názvy před i po změně.

| Katalog a verze | Volání | Průměr (µs) | P50 (µs) | P95 (µs) | P99 (µs) | Maximum (µs) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Původní, před | 48 000 | 21,22 | 19,54 | 25,71 | 34,04 | 923,67 |
| Původní, po | 48 000 | 18,63 | 17,13 | 23,21 | 32,75 | 550,21 |
| Jeden trigger `action`, před | 72 000 | 21,66 | 20,13 | 26,54 | 35,08 | 827,71 |
| Jeden trigger `action`, po | 72 000 | 18,79 | 17,63 | 22,75 | 30,17 | 669,58 |

V obou sériích klesl průměr ve všech 12 párech. Pro tři výsledky dohromady klesl o 2,87 µs (13,3 %), medián párové změny byl −2,73 µs. Na přesném původním vstupu klesl průměr o 2,59 µs (12,2 %), medián párové změny byl −2,75 µs. Všechny měřené běhy skončily shodným checkpointem pro svůj katalog, žádné volání nepřesáhlo 100 ms.

## Jednotlivé běhy a hranice měření

### Engine benchmark — Apple M3 Max; 16 CPUs; 48 GiB; darwin arm64 27.0.0

Native C++ ↔ WASM C++ on the same host; Node v26.13.0; en-US. Two fresh-process repeats in native/WASM then WASM/native order.

Setup uses finite C++ start/payment commands. Every backend resumes the same complete post-setup checkpoint: revisions, outside-rollback identity cursor and the four-word world RNG state continue unchanged. Each run uses 350 warmup and 700 measured fixed steps. A separate 1,050-step preflight per scenario compares every complete State, commit sequence and ordered event before timing. Measured final hashes and two renewal cycles of Moves, interactions, Jobs and hits must match.

Whole-call samples are primary and include SKB2 request encoding, owned byte ingress, request decode, C++ transaction, reply encoding/copy and reply decode on both hosts. CoreMs is secondary: the same command phase uses native std::chrono versus WASI clock_time_get through the Effect monotonic clock; their host clock overhead is not subtracted. Command runs do not capture a full checkpoint per step; snapshot runs additionally capture, encode and decode the complete checkpoint. Hot runs observe population outside timing every 50 steps. Schema checks and differential comparisons are outside the timed interval. These are explicit instrumentation boundaries, not identical internal functions. This is a headless continuation benchmark; it excludes Worker/client queries, rendering and host saves.

Every row is one fresh run: its percentiles are never pooled or trimmed. MAX is an observed sample, not a worst-case execution guarantee. Counts above 100 ms use 700 measured steps. Startup is observed separately; WASM module compilation/admission happens once per process, followed by one instance creation and exact checkpoint restoration.

| Scenario | Host | Boundary | Run | Spaces | Items | Whole mean ms | P50 ms | P95 ms | P99 ms | MAX ms | >100 ms count |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | native | command | 1 | 64 | 11200 | 7.68 | 6.82 | 11.15 | 12.20 | 14.50 | 0 |
| dense-64 | wasm | command | 1 | 64 | 11200 | 11.96 | 10.35 | 16.98 | 19.08 | 23.80 | 0 |
| eight-hubs | native | command | 1 | 64 | 2672 | 1.26 | 1.17 | 1.82 | 2.09 | 3.73 | 0 |
| eight-hubs | wasm | command | 1 | 64 | 2672 | 1.99 | 1.80 | 2.91 | 3.22 | 3.61 | 0 |
| eight-hubs-away | native | command | 1 | 64 | 2672 | 1.22 | 1.11 | 1.73 | 1.94 | 2.40 | 0 |
| eight-hubs-away | wasm | command | 1 | 64 | 2672 | 1.98 | 1.79 | 2.87 | 3.20 | 3.91 | 0 |
| five-hubs | native | command | 1 | 64 | 2006 | 0.89 | 0.80 | 1.28 | 1.45 | 2.41 | 0 |
| five-hubs | wasm | command | 1 | 64 | 2006 | 1.46 | 1.28 | 2.18 | 2.42 | 9.14 | 0 |
| small-world | native | command | 1 | 64 | 2152 | 0.98 | 0.94 | 1.34 | 1.54 | 1.74 | 0 |
| small-world | wasm | command | 1 | 64 | 2152 | 1.58 | 1.48 | 2.21 | 2.48 | 2.86 | 0 |
| small-world-away | native | command | 1 | 64 | 2152 | 0.99 | 0.95 | 1.35 | 1.55 | 2.34 | 0 |
| small-world-away | wasm | command | 1 | 64 | 2152 | 1.59 | 1.49 | 2.21 | 2.62 | 3.53 | 0 |
| dense-192 | native | command | 1 | 192 | 33600 | 24.43 | 21.43 | 35.81 | 39.31 | 44.11 | 0 |
| dense-192 | wasm | command | 1 | 192 | 33600 | 38.06 | 33.27 | 54.10 | 61.05 | 66.39 | 0 |
| gameplay-30 | native | command | 1 | 30 | 2583 | 0.13 | 0.10 | 0.55 | 0.91 | 1.57 | 0 |
| gameplay-30 | wasm | command | 1 | 30 | 2583 | 0.24 | 0.18 | 1.44 | 1.67 | 3.01 | 0 |
| gameplay-100 | native | command | 1 | 100 | 9134 | 0.61 | 0.45 | 2.12 | 3.39 | 7.06 | 0 |
| gameplay-100 | wasm | command | 1 | 100 | 9134 | 1.11 | 0.77 | 3.90 | 5.99 | 10.43 | 0 |
| gameplay-192 | native | command | 1 | 192 | 31057 | 3.01 | 1.73 | 7.79 | 18.99 | 26.80 | 0 |
| gameplay-192 | wasm | command | 1 | 192 | 31057 | 5.31 | 3.31 | 13.01 | 30.56 | 42.21 | 0 |
| scale-008 | native | command | 1 | 8 | 1400 | 0.93 | 0.84 | 1.34 | 1.47 | 2.20 | 0 |
| scale-008 | wasm | command | 1 | 8 | 1400 | 1.44 | 1.24 | 2.10 | 2.31 | 2.59 | 0 |
| scale-016 | native | command | 1 | 16 | 2800 | 1.84 | 1.63 | 2.67 | 2.96 | 3.30 | 0 |
| scale-016 | wasm | command | 1 | 16 | 2800 | 2.91 | 2.52 | 4.16 | 4.71 | 5.46 | 0 |
| scale-032 | native | command | 1 | 32 | 5600 | 3.71 | 3.29 | 5.29 | 5.94 | 7.56 | 0 |
| scale-032 | wasm | command | 1 | 32 | 5600 | 5.90 | 5.08 | 8.83 | 9.45 | 10.45 | 0 |
| scale-064 | native | command | 1 | 64 | 11200 | 7.64 | 6.75 | 11.20 | 12.00 | 15.50 | 0 |
| scale-064 | wasm | command | 1 | 64 | 11200 | 11.98 | 10.35 | 17.47 | 19.38 | 25.74 | 0 |
| scale-096 | native | command | 1 | 96 | 16800 | 11.83 | 10.71 | 17.04 | 19.02 | 24.74 | 0 |
| scale-096 | wasm | command | 1 | 96 | 16800 | 18.07 | 15.60 | 25.10 | 29.63 | 32.81 | 0 |
| scale-128 | native | command | 1 | 128 | 22400 | 15.71 | 13.85 | 23.00 | 24.57 | 28.33 | 0 |
| scale-128 | wasm | command | 1 | 128 | 22400 | 24.74 | 21.82 | 35.81 | 39.91 | 50.30 | 0 |
| scale-192 | native | command | 1 | 192 | 33600 | 24.26 | 21.32 | 35.94 | 38.43 | 43.33 | 0 |
| scale-192 | wasm | command | 1 | 192 | 33600 | 37.92 | 32.99 | 54.60 | 60.99 | 64.82 | 0 |
| ultra-64 | native | command | 1 | 64 | 15744 | 62.15 | 57.01 | 138.69 | 148.90 | 157.53 | 121 |
| ultra-64 | wasm | command | 1 | 64 | 15744 | 101.95 | 99.36 | 220.85 | 240.77 | 260.84 | 345 |
| ultra-64-conditions | native | command | 1 | 64 | 15744 | 75.48 | 70.67 | 152.13 | 162.66 | 171.39 | 210 |
| ultra-64-conditions | wasm | command | 1 | 64 | 15744 | 126.15 | 125.04 | 245.46 | 264.27 | 278.36 | 467 |
| dense-64 | wasm | command | 2 | 64 | 11200 | 11.76 | 10.13 | 16.53 | 18.80 | 19.34 | 0 |
| dense-64 | native | command | 2 | 64 | 11200 | 7.45 | 6.54 | 10.94 | 11.57 | 12.07 | 0 |
| eight-hubs | wasm | command | 2 | 64 | 2672 | 2.01 | 1.83 | 2.91 | 3.22 | 4.81 | 0 |
| eight-hubs | native | command | 2 | 64 | 2672 | 1.23 | 1.13 | 1.76 | 1.94 | 2.43 | 0 |
| eight-hubs-away | wasm | command | 2 | 64 | 2672 | 2.00 | 1.81 | 2.90 | 3.18 | 7.09 | 0 |
| eight-hubs-away | native | command | 2 | 64 | 2672 | 1.22 | 1.12 | 1.74 | 1.92 | 2.41 | 0 |
| five-hubs | wasm | command | 2 | 64 | 2006 | 1.44 | 1.28 | 2.12 | 2.34 | 2.47 | 0 |
| five-hubs | native | command | 2 | 64 | 2006 | 0.89 | 0.81 | 1.28 | 1.47 | 2.11 | 0 |
| small-world | wasm | command | 2 | 64 | 2152 | 1.60 | 1.51 | 2.22 | 2.52 | 2.85 | 0 |
| small-world | native | command | 2 | 64 | 2152 | 0.98 | 0.93 | 1.35 | 1.55 | 2.08 | 0 |
| small-world-away | wasm | command | 2 | 64 | 2152 | 1.61 | 1.52 | 2.26 | 2.53 | 4.22 | 0 |
| small-world-away | native | command | 2 | 64 | 2152 | 0.98 | 0.93 | 1.33 | 1.51 | 1.97 | 0 |
| dense-192 | wasm | command | 2 | 192 | 33600 | 38.00 | 32.97 | 56.60 | 61.50 | 65.03 | 0 |
| dense-192 | native | command | 2 | 192 | 33600 | 24.44 | 21.42 | 36.14 | 38.34 | 45.19 | 0 |
| gameplay-30 | wasm | command | 2 | 30 | 2583 | 0.24 | 0.18 | 0.90 | 1.65 | 3.21 | 0 |
| gameplay-30 | native | command | 2 | 30 | 2583 | 0.14 | 0.10 | 0.52 | 0.91 | 1.59 | 0 |
| gameplay-100 | wasm | command | 2 | 100 | 9134 | 1.10 | 0.60 | 3.41 | 6.04 | 10.15 | 0 |
| gameplay-100 | native | command | 2 | 100 | 9134 | 0.61 | 0.47 | 1.91 | 3.42 | 6.26 | 0 |
| gameplay-192 | wasm | command | 2 | 192 | 31057 | 5.19 | 2.74 | 12.56 | 29.92 | 41.81 | 0 |
| gameplay-192 | native | command | 2 | 192 | 31057 | 2.99 | 2.17 | 8.25 | 17.69 | 24.70 | 0 |
| scale-008 | wasm | command | 2 | 8 | 1400 | 1.46 | 1.25 | 2.17 | 2.31 | 8.91 | 0 |
| scale-008 | native | command | 2 | 8 | 1400 | 0.92 | 0.82 | 1.32 | 1.42 | 1.52 | 0 |
| scale-016 | wasm | command | 2 | 16 | 2800 | 2.90 | 2.51 | 4.30 | 4.76 | 5.33 | 0 |
| scale-016 | native | command | 2 | 16 | 2800 | 1.83 | 1.61 | 2.66 | 2.99 | 3.89 | 0 |
| scale-032 | wasm | command | 2 | 32 | 5600 | 5.88 | 5.10 | 8.76 | 9.40 | 10.65 | 0 |
| scale-032 | native | command | 2 | 32 | 5600 | 3.69 | 3.22 | 5.43 | 5.92 | 7.14 | 0 |
| scale-064 | wasm | command | 2 | 64 | 11200 | 12.03 | 10.44 | 18.00 | 19.62 | 22.21 | 0 |
| scale-064 | native | command | 2 | 64 | 11200 | 7.54 | 6.62 | 10.79 | 11.84 | 13.28 | 0 |
| scale-096 | wasm | command | 2 | 96 | 16800 | 18.41 | 16.09 | 27.11 | 30.25 | 37.40 | 0 |
| scale-096 | native | command | 2 | 96 | 16800 | 11.51 | 10.16 | 16.85 | 18.24 | 20.68 | 0 |
| scale-128 | wasm | command | 2 | 128 | 22400 | 24.66 | 21.55 | 33.24 | 39.64 | 42.37 | 0 |
| scale-128 | native | command | 2 | 128 | 22400 | 15.77 | 13.86 | 23.03 | 24.85 | 35.88 | 0 |
| scale-192 | wasm | command | 2 | 192 | 33600 | 38.05 | 33.21 | 54.58 | 61.10 | 63.09 | 0 |
| scale-192 | native | command | 2 | 192 | 33600 | 24.31 | 21.33 | 35.69 | 37.96 | 48.00 | 0 |
| ultra-64 | wasm | command | 2 | 64 | 15744 | 101.18 | 99.12 | 218.88 | 238.97 | 254.80 | 340 |
| ultra-64 | native | command | 2 | 64 | 15744 | 62.03 | 56.91 | 137.91 | 148.42 | 156.71 | 119 |
| ultra-64-conditions | wasm | command | 2 | 64 | 15744 | 127.37 | 126.56 | 248.22 | 266.52 | 278.40 | 467 |
| ultra-64-conditions | native | command | 2 | 64 | 15744 | 75.36 | 70.66 | 151.95 | 165.63 | 171.46 | 210 |
| dense-64 | native | snapshot | 1 | 64 | 11200 | 33.22 | 32.65 | 36.76 | 38.58 | 40.79 | 0 |
| dense-64 | wasm | snapshot | 1 | 64 | 11200 | 40.05 | 38.79 | 45.92 | 47.82 | 54.69 | 0 |
| eight-hubs | native | snapshot | 1 | 64 | 2672 | 6.58 | 6.55 | 7.16 | 7.45 | 8.90 | 0 |
| eight-hubs | wasm | snapshot | 1 | 64 | 2672 | 7.98 | 7.90 | 8.98 | 9.71 | 10.60 | 0 |
| eight-hubs-away | native | snapshot | 1 | 64 | 2672 | 6.66 | 6.62 | 7.24 | 7.62 | 8.16 | 0 |
| eight-hubs-away | wasm | snapshot | 1 | 64 | 2672 | 7.92 | 7.87 | 8.80 | 9.35 | 10.57 | 0 |
| five-hubs | native | snapshot | 1 | 64 | 2006 | 5.02 | 4.99 | 5.48 | 5.75 | 7.50 | 0 |
| five-hubs | wasm | snapshot | 1 | 64 | 2006 | 6.00 | 5.98 | 6.70 | 7.11 | 7.46 | 0 |
| small-world | native | snapshot | 1 | 64 | 2152 | 5.40 | 5.36 | 5.88 | 6.12 | 7.12 | 0 |
| small-world | wasm | snapshot | 1 | 64 | 2152 | 6.40 | 6.37 | 7.14 | 7.54 | 8.97 | 0 |
| small-world-away | native | snapshot | 1 | 64 | 2152 | 5.36 | 5.32 | 5.86 | 6.24 | 9.77 | 0 |
| small-world-away | wasm | snapshot | 1 | 64 | 2152 | 6.40 | 6.34 | 7.14 | 7.54 | 7.81 | 0 |
| dense-192 | native | snapshot | 1 | 192 | 33600 | 103.65 | 101.28 | 115.78 | 123.49 | 133.51 | 397 |
| dense-192 | wasm | snapshot | 1 | 192 | 33600 | 126.68 | 121.83 | 145.55 | 149.62 | 160.57 | 700 |
| gameplay-30 | native | snapshot | 1 | 30 | 2583 | 6.10 | 5.96 | 6.77 | 7.31 | 9.52 | 0 |
| gameplay-30 | wasm | snapshot | 1 | 30 | 2583 | 6.81 | 6.64 | 7.87 | 8.55 | 10.59 | 0 |
| gameplay-100 | native | snapshot | 1 | 100 | 9134 | 22.21 | 22.05 | 24.40 | 25.51 | 27.61 | 0 |
| gameplay-100 | wasm | snapshot | 1 | 100 | 9134 | 24.82 | 24.46 | 28.51 | 30.27 | 33.48 | 0 |
| gameplay-192 | native | snapshot | 1 | 192 | 31057 | 85.82 | 84.71 | 97.40 | 105.62 | 109.16 | 17 |
| gameplay-192 | wasm | snapshot | 1 | 192 | 31057 | 97.13 | 95.67 | 113.84 | 122.76 | 139.11 | 115 |
| scale-008 | native | snapshot | 1 | 8 | 1400 | 4.11 | 4.05 | 4.57 | 4.96 | 14.03 | 0 |
| scale-008 | wasm | snapshot | 1 | 8 | 1400 | 5.00 | 4.88 | 5.76 | 6.08 | 7.39 | 0 |
| scale-016 | native | snapshot | 1 | 16 | 2800 | 8.21 | 8.14 | 9.09 | 9.78 | 11.53 | 0 |
| scale-016 | wasm | snapshot | 1 | 16 | 2800 | 10.04 | 9.84 | 11.50 | 12.04 | 13.06 | 0 |
| scale-032 | native | snapshot | 1 | 32 | 5600 | 16.52 | 16.30 | 18.27 | 19.03 | 29.42 | 0 |
| scale-032 | wasm | snapshot | 1 | 32 | 5600 | 20.01 | 19.40 | 22.93 | 24.32 | 27.75 | 0 |
| scale-064 | native | snapshot | 1 | 64 | 11200 | 33.05 | 32.44 | 36.68 | 37.81 | 52.46 | 0 |
| scale-064 | wasm | snapshot | 1 | 64 | 11200 | 40.36 | 39.01 | 46.28 | 47.74 | 53.84 | 0 |
| scale-096 | native | snapshot | 1 | 96 | 16800 | 50.65 | 49.80 | 55.72 | 58.25 | 64.21 | 0 |
| scale-096 | wasm | snapshot | 1 | 96 | 16800 | 61.07 | 58.84 | 70.10 | 72.33 | 76.79 | 0 |
| scale-128 | native | snapshot | 1 | 128 | 22400 | 68.98 | 67.84 | 76.79 | 78.97 | 83.61 | 0 |
| scale-128 | wasm | snapshot | 1 | 128 | 22400 | 82.57 | 79.85 | 94.80 | 98.02 | 108.51 | 3 |
| scale-192 | native | snapshot | 1 | 192 | 33600 | 104.01 | 101.68 | 115.67 | 122.32 | 129.90 | 428 |
| scale-192 | wasm | snapshot | 1 | 192 | 33600 | 125.99 | 121.07 | 145.04 | 149.51 | 162.47 | 700 |
| ultra-64 | native | snapshot | 1 | 64 | 15744 | 172.88 | 168.19 | 249.14 | 263.10 | 267.18 | 700 |
| ultra-64 | wasm | snapshot | 1 | 64 | 15744 | 225.18 | 225.63 | 341.83 | 355.80 | 360.98 | 700 |
| ultra-64-conditions | native | snapshot | 1 | 64 | 15744 | 208.75 | 206.31 | 285.47 | 303.64 | 315.93 | 700 |
| ultra-64-conditions | wasm | snapshot | 1 | 64 | 15744 | 273.80 | 272.03 | 391.26 | 405.74 | 426.08 | 700 |
| dense-64 | wasm | snapshot | 2 | 64 | 11200 | 40.14 | 38.74 | 46.06 | 47.76 | 51.81 | 0 |
| dense-64 | native | snapshot | 2 | 64 | 11200 | 33.27 | 32.76 | 36.74 | 38.08 | 44.00 | 0 |
| eight-hubs | wasm | snapshot | 2 | 64 | 2672 | 7.90 | 7.80 | 8.81 | 9.25 | 19.10 | 0 |
| eight-hubs | native | snapshot | 2 | 64 | 2672 | 6.61 | 6.56 | 7.21 | 7.55 | 15.14 | 0 |
| eight-hubs-away | wasm | snapshot | 2 | 64 | 2672 | 7.94 | 7.82 | 8.88 | 9.31 | 10.19 | 0 |
| eight-hubs-away | native | snapshot | 2 | 64 | 2672 | 6.54 | 6.51 | 7.13 | 7.50 | 8.70 | 0 |
| five-hubs | wasm | snapshot | 2 | 64 | 2006 | 6.00 | 5.94 | 6.70 | 7.06 | 17.91 | 0 |
| five-hubs | native | snapshot | 2 | 64 | 2006 | 5.03 | 5.00 | 5.57 | 5.75 | 8.60 | 0 |
| small-world | wasm | snapshot | 2 | 64 | 2152 | 6.45 | 6.42 | 7.24 | 7.49 | 8.28 | 0 |
| small-world | native | snapshot | 2 | 64 | 2152 | 5.37 | 5.33 | 5.90 | 6.14 | 8.81 | 0 |
| small-world-away | wasm | snapshot | 2 | 64 | 2152 | 6.43 | 6.39 | 7.20 | 7.63 | 9.31 | 0 |
| small-world-away | native | snapshot | 2 | 64 | 2152 | 5.33 | 5.29 | 5.79 | 6.23 | 8.79 | 0 |
| dense-192 | wasm | snapshot | 2 | 192 | 33600 | 125.87 | 121.22 | 145.21 | 150.00 | 164.28 | 700 |
| dense-192 | native | snapshot | 2 | 192 | 33600 | 103.32 | 100.86 | 114.91 | 123.10 | 128.13 | 394 |
| gameplay-30 | wasm | snapshot | 2 | 30 | 2583 | 6.86 | 6.69 | 7.91 | 8.67 | 10.25 | 0 |
| gameplay-30 | native | snapshot | 2 | 30 | 2583 | 6.05 | 5.92 | 6.70 | 7.18 | 7.48 | 0 |
| gameplay-100 | wasm | snapshot | 2 | 100 | 9134 | 25.19 | 24.85 | 28.65 | 30.56 | 34.25 | 0 |
| gameplay-100 | native | snapshot | 2 | 100 | 9134 | 22.01 | 21.80 | 24.37 | 25.68 | 32.44 | 0 |
| gameplay-192 | wasm | snapshot | 2 | 192 | 31057 | 97.96 | 96.27 | 116.82 | 125.89 | 141.50 | 129 |
| gameplay-192 | native | snapshot | 2 | 192 | 31057 | 86.76 | 85.50 | 98.71 | 105.32 | 111.84 | 28 |
| scale-008 | wasm | snapshot | 2 | 8 | 1400 | 5.00 | 4.90 | 5.72 | 6.08 | 7.88 | 0 |
| scale-008 | native | snapshot | 2 | 8 | 1400 | 4.11 | 4.10 | 4.55 | 4.84 | 5.35 | 0 |
| scale-016 | wasm | snapshot | 2 | 16 | 2800 | 9.99 | 9.79 | 11.39 | 12.36 | 16.74 | 0 |
| scale-016 | native | snapshot | 2 | 16 | 2800 | 8.38 | 8.32 | 9.26 | 9.84 | 10.61 | 0 |
| scale-032 | wasm | snapshot | 2 | 32 | 5600 | 20.23 | 19.66 | 23.02 | 24.05 | 28.11 | 0 |
| scale-032 | native | snapshot | 2 | 32 | 5600 | 16.52 | 16.35 | 18.18 | 19.15 | 20.92 | 0 |
| scale-064 | wasm | snapshot | 2 | 64 | 11200 | 40.22 | 38.85 | 46.22 | 47.90 | 52.50 | 0 |
| scale-064 | native | snapshot | 2 | 64 | 11200 | 33.09 | 32.52 | 36.57 | 37.60 | 42.92 | 0 |
| scale-096 | wasm | snapshot | 2 | 96 | 16800 | 61.29 | 59.09 | 70.70 | 72.75 | 75.91 | 0 |
| scale-096 | native | snapshot | 2 | 96 | 16800 | 50.14 | 49.33 | 55.48 | 57.38 | 64.94 | 0 |
| scale-128 | wasm | snapshot | 2 | 128 | 22400 | 82.64 | 79.84 | 94.84 | 99.84 | 102.88 | 7 |
| scale-128 | native | snapshot | 2 | 128 | 22400 | 68.45 | 67.24 | 76.29 | 79.80 | 85.94 | 0 |
| scale-192 | wasm | snapshot | 2 | 192 | 33600 | 125.61 | 120.87 | 145.00 | 150.26 | 159.96 | 700 |
| scale-192 | native | snapshot | 2 | 192 | 33600 | 103.65 | 100.98 | 115.55 | 118.98 | 128.40 | 416 |
| ultra-64 | wasm | snapshot | 2 | 64 | 15744 | 224.44 | 225.48 | 339.29 | 356.20 | 366.02 | 700 |
| ultra-64 | native | snapshot | 2 | 64 | 15744 | 173.77 | 168.84 | 251.14 | 264.80 | 278.86 | 700 |
| ultra-64-conditions | wasm | snapshot | 2 | 64 | 15744 | 274.40 | 273.73 | 398.78 | 418.36 | 428.32 | 700 |
| ultra-64-conditions | native | snapshot | 2 | 64 | 15744 | 209.77 | 205.52 | 288.34 | 301.85 | 312.31 | 700 |

| Scenario | Host | Boundary | Run | Core mean ms | P50 ms | P95 ms | P99 ms | MAX ms | >100 ms count |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | native | command | 1 | 6.83 | 6.16 | 9.77 | 10.48 | 13.97 | 0 |
| dense-64 | wasm | command | 1 | 10.69 | 9.32 | 14.80 | 16.87 | 22.20 | 0 |
| eight-hubs | native | command | 1 | 1.09 | 1.01 | 1.53 | 1.73 | 3.38 | 0 |
| eight-hubs | wasm | command | 1 | 1.75 | 1.59 | 2.37 | 2.77 | 3.06 | 0 |
| eight-hubs-away | native | command | 1 | 1.06 | 0.98 | 1.44 | 1.62 | 1.71 | 0 |
| eight-hubs-away | wasm | command | 1 | 1.74 | 1.57 | 2.40 | 2.80 | 2.92 | 0 |
| five-hubs | native | command | 1 | 0.76 | 0.69 | 1.07 | 1.19 | 1.45 | 0 |
| five-hubs | wasm | command | 1 | 1.27 | 1.12 | 1.88 | 2.07 | 7.47 | 0 |
| small-world | native | command | 1 | 0.85 | 0.81 | 1.14 | 1.29 | 1.40 | 0 |
| small-world | wasm | command | 1 | 1.39 | 1.31 | 1.91 | 2.15 | 2.33 | 0 |
| small-world-away | native | command | 1 | 0.85 | 0.82 | 1.15 | 1.30 | 1.42 | 0 |
| small-world-away | wasm | command | 1 | 1.39 | 1.32 | 1.90 | 2.18 | 2.34 | 0 |
| dense-192 | native | command | 1 | 21.88 | 19.41 | 31.72 | 33.81 | 38.34 | 0 |
| dense-192 | wasm | command | 1 | 34.04 | 29.72 | 47.67 | 54.02 | 58.25 | 0 |
| gameplay-30 | native | command | 1 | 0.11 | 0.08 | 0.37 | 0.69 | 1.29 | 0 |
| gameplay-30 | wasm | command | 1 | 0.20 | 0.15 | 0.69 | 1.31 | 2.56 | 0 |
| gameplay-100 | native | command | 1 | 0.48 | 0.42 | 1.44 | 2.63 | 5.48 | 0 |
| gameplay-100 | wasm | command | 1 | 0.91 | 0.71 | 2.89 | 4.79 | 8.97 | 0 |
| gameplay-192 | native | command | 1 | 2.40 | 1.70 | 5.66 | 14.67 | 21.08 | 0 |
| gameplay-192 | wasm | command | 1 | 4.44 | 3.25 | 10.05 | 24.91 | 35.89 | 0 |
| scale-008 | native | command | 1 | 0.81 | 0.73 | 1.13 | 1.24 | 1.48 | 0 |
| scale-008 | wasm | command | 1 | 1.27 | 1.11 | 1.72 | 2.00 | 2.11 | 0 |
| scale-016 | native | command | 1 | 1.62 | 1.46 | 2.12 | 2.52 | 2.70 | 0 |
| scale-016 | wasm | command | 1 | 2.58 | 2.26 | 3.56 | 4.12 | 4.84 | 0 |
| scale-032 | native | command | 1 | 3.28 | 2.94 | 4.39 | 5.10 | 5.39 | 0 |
| scale-032 | wasm | command | 1 | 5.24 | 4.57 | 7.27 | 8.32 | 8.82 | 0 |
| scale-064 | native | command | 1 | 6.71 | 6.03 | 9.05 | 10.28 | 12.34 | 0 |
| scale-064 | wasm | command | 1 | 10.70 | 9.29 | 16.01 | 16.91 | 24.15 | 0 |
| scale-096 | native | command | 1 | 10.48 | 9.45 | 14.99 | 16.21 | 18.07 | 0 |
| scale-096 | wasm | command | 1 | 16.12 | 14.00 | 22.91 | 25.63 | 28.79 | 0 |
| scale-128 | native | command | 1 | 14.01 | 12.51 | 20.06 | 21.34 | 27.04 | 0 |
| scale-128 | wasm | command | 1 | 22.13 | 19.22 | 32.72 | 34.94 | 46.36 | 0 |
| scale-192 | native | command | 1 | 21.69 | 19.34 | 29.88 | 33.13 | 38.04 | 0 |
| scale-192 | wasm | command | 1 | 33.97 | 29.57 | 49.65 | 53.68 | 55.70 | 0 |
| ultra-64 | native | command | 1 | 50.25 | 41.41 | 115.68 | 123.96 | 128.80 | 116 |
| ultra-64 | wasm | command | 1 | 84.04 | 75.55 | 188.08 | 203.57 | 211.81 | 234 |
| ultra-64-conditions | native | command | 1 | 63.64 | 55.32 | 130.27 | 138.98 | 140.33 | 185 |
| ultra-64-conditions | wasm | command | 1 | 108.35 | 101.12 | 212.49 | 227.61 | 241.10 | 355 |
| dense-64 | wasm | command | 2 | 10.50 | 9.11 | 14.25 | 16.69 | 17.09 | 0 |
| dense-64 | native | command | 2 | 6.63 | 5.90 | 8.95 | 10.10 | 10.30 | 0 |
| eight-hubs | wasm | command | 2 | 1.77 | 1.59 | 2.56 | 2.81 | 4.42 | 0 |
| eight-hubs | native | command | 2 | 1.06 | 0.98 | 1.43 | 1.61 | 1.76 | 0 |
| eight-hubs-away | wasm | command | 2 | 1.76 | 1.59 | 2.38 | 2.75 | 6.68 | 0 |
| eight-hubs-away | native | command | 2 | 1.06 | 0.98 | 1.47 | 1.60 | 1.70 | 0 |
| five-hubs | wasm | command | 2 | 1.26 | 1.12 | 1.77 | 2.05 | 2.15 | 0 |
| five-hubs | native | command | 2 | 0.76 | 0.70 | 1.06 | 1.19 | 1.30 | 0 |
| small-world | wasm | command | 2 | 1.40 | 1.32 | 1.91 | 2.19 | 2.39 | 0 |
| small-world | native | command | 2 | 0.85 | 0.82 | 1.14 | 1.28 | 1.35 | 0 |
| small-world-away | wasm | command | 2 | 1.40 | 1.33 | 1.90 | 2.15 | 2.38 | 0 |
| small-world-away | native | command | 2 | 0.84 | 0.81 | 1.14 | 1.28 | 1.37 | 0 |
| dense-192 | wasm | command | 2 | 33.98 | 29.52 | 49.82 | 53.78 | 56.19 | 0 |
| dense-192 | native | command | 2 | 21.85 | 19.43 | 30.30 | 33.65 | 35.39 | 0 |
| gameplay-30 | wasm | command | 2 | 0.20 | 0.15 | 0.75 | 1.33 | 2.73 | 0 |
| gameplay-30 | native | command | 2 | 0.11 | 0.08 | 0.38 | 0.69 | 1.30 | 0 |
| gameplay-100 | wasm | command | 2 | 0.91 | 0.56 | 2.83 | 4.75 | 8.72 | 0 |
| gameplay-100 | native | command | 2 | 0.48 | 0.42 | 1.49 | 2.66 | 4.84 | 0 |
| gameplay-192 | wasm | command | 2 | 4.34 | 2.69 | 9.78 | 24.19 | 35.00 | 0 |
| gameplay-192 | native | command | 2 | 2.40 | 2.05 | 5.53 | 14.64 | 20.92 | 0 |
| scale-008 | wasm | command | 2 | 1.29 | 1.11 | 1.77 | 2.03 | 8.52 | 0 |
| scale-008 | native | command | 2 | 0.80 | 0.72 | 1.08 | 1.21 | 1.25 | 0 |
| scale-016 | wasm | command | 2 | 2.57 | 2.24 | 3.40 | 4.10 | 4.27 | 0 |
| scale-016 | native | command | 2 | 1.61 | 1.44 | 2.17 | 2.45 | 2.61 | 0 |
| scale-032 | wasm | command | 2 | 5.22 | 4.57 | 7.47 | 8.31 | 9.50 | 0 |
| scale-032 | native | command | 2 | 3.26 | 2.89 | 4.75 | 5.00 | 6.80 | 0 |
| scale-064 | wasm | command | 2 | 10.75 | 9.40 | 15.57 | 17.18 | 21.03 | 0 |
| scale-064 | native | command | 2 | 6.70 | 5.97 | 9.13 | 10.26 | 11.82 | 0 |
| scale-096 | wasm | command | 2 | 16.44 | 14.38 | 23.72 | 26.06 | 35.01 | 0 |
| scale-096 | native | command | 2 | 10.25 | 9.15 | 13.58 | 15.85 | 18.26 | 0 |
| scale-128 | wasm | command | 2 | 22.05 | 19.20 | 29.47 | 34.93 | 37.03 | 0 |
| scale-128 | native | command | 2 | 14.05 | 12.55 | 19.68 | 21.50 | 25.60 | 0 |
| scale-192 | wasm | command | 2 | 34.02 | 29.69 | 49.75 | 53.38 | 55.83 | 0 |
| scale-192 | native | command | 2 | 21.75 | 19.36 | 29.02 | 33.37 | 35.24 | 0 |
| ultra-64 | wasm | command | 2 | 83.58 | 75.62 | 186.26 | 202.18 | 219.16 | 234 |
| ultra-64 | native | command | 2 | 50.25 | 41.77 | 115.73 | 124.38 | 128.57 | 116 |
| ultra-64-conditions | wasm | command | 2 | 109.13 | 101.36 | 213.70 | 229.15 | 231.00 | 351 |
| ultra-64-conditions | native | command | 2 | 63.58 | 55.21 | 130.19 | 138.84 | 145.75 | 174 |
| dense-64 | native | snapshot | 1 | 7.09 | 6.35 | 9.33 | 10.82 | 12.14 | 0 |
| dense-64 | wasm | snapshot | 1 | 11.09 | 9.75 | 15.02 | 17.63 | 20.25 | 0 |
| eight-hubs | native | snapshot | 1 | 1.18 | 1.11 | 1.63 | 1.77 | 1.95 | 0 |
| eight-hubs | wasm | snapshot | 1 | 1.91 | 1.77 | 2.72 | 2.98 | 3.13 | 0 |
| eight-hubs-away | native | snapshot | 1 | 1.18 | 1.12 | 1.62 | 1.76 | 1.98 | 0 |
| eight-hubs-away | wasm | snapshot | 1 | 1.90 | 1.75 | 2.70 | 2.97 | 3.47 | 0 |
| five-hubs | native | snapshot | 1 | 0.86 | 0.81 | 1.21 | 1.31 | 1.60 | 0 |
| five-hubs | wasm | snapshot | 1 | 1.38 | 1.26 | 1.90 | 2.19 | 2.44 | 0 |
| small-world | native | snapshot | 1 | 0.96 | 0.93 | 1.27 | 1.42 | 1.65 | 0 |
| small-world | wasm | snapshot | 1 | 1.52 | 1.46 | 2.06 | 2.31 | 3.80 | 0 |
| small-world-away | native | snapshot | 1 | 0.96 | 0.92 | 1.27 | 1.44 | 5.36 | 0 |
| small-world-away | wasm | snapshot | 1 | 1.51 | 1.47 | 2.09 | 2.33 | 2.50 | 0 |
| dense-192 | native | snapshot | 1 | 21.95 | 19.64 | 28.92 | 33.49 | 37.64 | 0 |
| dense-192 | wasm | snapshot | 1 | 34.25 | 29.81 | 50.98 | 54.12 | 56.67 | 0 |
| gameplay-30 | native | snapshot | 1 | 0.15 | 0.11 | 0.43 | 0.81 | 1.47 | 0 |
| gameplay-30 | wasm | snapshot | 1 | 0.26 | 0.20 | 0.90 | 1.45 | 2.67 | 0 |
| gameplay-100 | native | snapshot | 1 | 0.65 | 0.54 | 2.22 | 2.90 | 5.00 | 0 |
| gameplay-100 | wasm | snapshot | 1 | 1.15 | 0.87 | 3.41 | 5.27 | 9.12 | 0 |
| gameplay-192 | native | snapshot | 1 | 2.83 | 2.05 | 5.88 | 14.87 | 21.20 | 0 |
| gameplay-192 | wasm | snapshot | 1 | 4.91 | 4.68 | 10.88 | 24.45 | 36.41 | 0 |
| scale-008 | native | snapshot | 1 | 0.85 | 0.78 | 1.16 | 1.31 | 2.02 | 0 |
| scale-008 | wasm | snapshot | 1 | 1.35 | 1.19 | 1.82 | 2.15 | 2.30 | 0 |
| scale-016 | native | snapshot | 1 | 1.75 | 1.58 | 2.47 | 2.62 | 3.13 | 0 |
| scale-016 | wasm | snapshot | 1 | 2.74 | 2.40 | 3.71 | 4.29 | 4.58 | 0 |
| scale-032 | native | snapshot | 1 | 3.53 | 3.16 | 5.01 | 5.37 | 5.95 | 0 |
| scale-032 | wasm | snapshot | 1 | 5.57 | 4.90 | 7.45 | 8.76 | 9.92 | 0 |
| scale-064 | native | snapshot | 1 | 7.09 | 6.36 | 9.91 | 10.76 | 11.14 | 0 |
| scale-064 | wasm | snapshot | 1 | 11.12 | 9.67 | 16.09 | 17.35 | 18.69 | 0 |
| scale-096 | native | snapshot | 1 | 10.81 | 9.69 | 15.14 | 16.59 | 19.64 | 0 |
| scale-096 | wasm | snapshot | 1 | 16.67 | 14.54 | 23.47 | 26.37 | 29.43 | 0 |
| scale-128 | native | snapshot | 1 | 14.35 | 12.80 | 18.87 | 22.05 | 23.08 | 0 |
| scale-128 | wasm | snapshot | 1 | 22.63 | 19.85 | 30.16 | 35.45 | 36.09 | 0 |
| scale-192 | native | snapshot | 1 | 22.07 | 19.77 | 29.80 | 33.65 | 38.51 | 0 |
| scale-192 | wasm | snapshot | 1 | 34.24 | 29.73 | 45.26 | 54.50 | 56.31 | 0 |
| ultra-64 | native | snapshot | 1 | 50.05 | 41.24 | 115.62 | 123.35 | 125.58 | 116 |
| ultra-64 | wasm | snapshot | 1 | 83.29 | 76.03 | 185.16 | 199.56 | 203.78 | 235 |
| ultra-64-conditions | native | snapshot | 1 | 63.51 | 54.94 | 130.29 | 138.26 | 143.95 | 168 |
| ultra-64-conditions | wasm | snapshot | 1 | 109.18 | 101.28 | 214.24 | 228.96 | 233.34 | 354 |
| dense-64 | wasm | snapshot | 2 | 11.09 | 9.69 | 14.86 | 17.45 | 17.76 | 0 |
| dense-64 | native | snapshot | 2 | 7.10 | 6.38 | 10.06 | 10.64 | 11.64 | 0 |
| eight-hubs | wasm | snapshot | 2 | 1.89 | 1.75 | 2.59 | 2.91 | 3.19 | 0 |
| eight-hubs | native | snapshot | 2 | 1.20 | 1.10 | 1.64 | 1.80 | 9.56 | 0 |
| eight-hubs-away | wasm | snapshot | 2 | 1.89 | 1.73 | 2.68 | 2.95 | 3.63 | 0 |
| eight-hubs-away | native | snapshot | 2 | 1.18 | 1.11 | 1.62 | 1.75 | 2.03 | 0 |
| five-hubs | wasm | snapshot | 2 | 1.37 | 1.25 | 1.95 | 2.15 | 2.24 | 0 |
| five-hubs | native | snapshot | 2 | 0.87 | 0.81 | 1.20 | 1.32 | 3.24 | 0 |
| small-world | wasm | snapshot | 2 | 1.54 | 1.49 | 2.12 | 2.36 | 2.63 | 0 |
| small-world | native | snapshot | 2 | 0.95 | 0.93 | 1.27 | 1.44 | 1.58 | 0 |
| small-world-away | wasm | snapshot | 2 | 1.52 | 1.46 | 2.10 | 2.32 | 2.47 | 0 |
| small-world-away | native | snapshot | 2 | 0.95 | 0.92 | 1.27 | 1.40 | 1.56 | 0 |
| dense-192 | wasm | snapshot | 2 | 34.45 | 29.99 | 45.32 | 54.87 | 58.11 | 0 |
| dense-192 | native | snapshot | 2 | 22.16 | 19.81 | 32.11 | 33.63 | 40.87 | 0 |
| gameplay-30 | wasm | snapshot | 2 | 0.27 | 0.19 | 0.81 | 1.51 | 2.66 | 0 |
| gameplay-30 | native | snapshot | 2 | 0.15 | 0.11 | 0.44 | 0.84 | 1.45 | 0 |
| gameplay-100 | wasm | snapshot | 2 | 1.15 | 0.76 | 3.17 | 5.09 | 9.33 | 0 |
| gameplay-100 | native | snapshot | 2 | 0.66 | 0.46 | 2.52 | 2.92 | 5.30 | 0 |
| gameplay-192 | wasm | snapshot | 2 | 4.91 | 3.02 | 10.71 | 25.06 | 35.89 | 0 |
| gameplay-192 | native | snapshot | 2 | 2.83 | 1.83 | 5.83 | 14.80 | 21.73 | 0 |
| scale-008 | wasm | snapshot | 2 | 1.35 | 1.18 | 1.89 | 2.11 | 2.41 | 0 |
| scale-008 | native | snapshot | 2 | 0.86 | 0.78 | 1.19 | 1.29 | 1.44 | 0 |
| scale-016 | wasm | snapshot | 2 | 2.73 | 2.41 | 3.77 | 4.30 | 4.82 | 0 |
| scale-016 | native | snapshot | 2 | 1.75 | 1.58 | 2.40 | 2.63 | 2.75 | 0 |
| scale-032 | wasm | snapshot | 2 | 5.54 | 4.91 | 7.62 | 8.53 | 9.70 | 0 |
| scale-032 | native | snapshot | 2 | 3.56 | 3.22 | 4.85 | 5.42 | 6.41 | 0 |
| scale-064 | wasm | snapshot | 2 | 11.06 | 9.69 | 14.95 | 17.23 | 19.10 | 0 |
| scale-064 | native | snapshot | 2 | 7.09 | 6.37 | 10.06 | 10.74 | 11.54 | 0 |
| scale-096 | wasm | snapshot | 2 | 16.72 | 14.57 | 22.99 | 26.34 | 27.86 | 0 |
| scale-096 | native | snapshot | 2 | 10.73 | 9.59 | 15.26 | 16.36 | 20.32 | 0 |
| scale-128 | wasm | snapshot | 2 | 22.42 | 19.61 | 29.39 | 35.41 | 38.40 | 0 |
| scale-128 | native | snapshot | 2 | 14.46 | 12.88 | 20.84 | 22.27 | 30.10 | 0 |
| scale-192 | wasm | snapshot | 2 | 34.29 | 29.96 | 46.50 | 54.88 | 56.62 | 0 |
| scale-192 | native | snapshot | 2 | 22.01 | 19.70 | 30.76 | 33.89 | 36.99 | 0 |
| ultra-64 | wasm | snapshot | 2 | 83.64 | 76.90 | 187.32 | 201.86 | 211.01 | 234 |
| ultra-64 | native | snapshot | 2 | 50.11 | 41.41 | 116.20 | 123.81 | 133.04 | 116 |
| ultra-64-conditions | wasm | snapshot | 2 | 109.34 | 101.25 | 214.60 | 229.17 | 230.84 | 355 |
| ultra-64-conditions | native | snapshot | 2 | 63.75 | 54.92 | 130.61 | 139.26 | 147.37 | 187 |

| Scenario | Host | Boundary | Run | Image read ms | WASM compile/admit ms | Native module load ms | Instance/restore ms | Process total ms |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| dense-64 | native | command | 1 | 0.00 | 0.00 | 1.06 | 27.92 | 10255.06 |
| dense-64 | wasm | command | 1 | 0.73 | 2.04 | 0.00 | 63.05 | 15004.34 |
| eight-hubs | native | command | 1 | 0.00 | 0.00 | 0.99 | 7.96 | 1867.84 |
| eight-hubs | wasm | command | 1 | 1.22 | 2.09 | 0.00 | 25.36 | 2693.76 |
| eight-hubs-away | native | command | 1 | 0.00 | 0.00 | 1.04 | 8.13 | 1824.66 |
| eight-hubs-away | wasm | command | 1 | 1.10 | 2.06 | 0.00 | 25.39 | 2681.00 |
| five-hubs | native | command | 1 | 0.00 | 0.00 | 0.99 | 6.14 | 1368.20 |
| five-hubs | wasm | command | 1 | 1.13 | 2.05 | 0.00 | 21.00 | 2027.32 |
| small-world | native | command | 1 | 0.00 | 0.00 | 1.01 | 6.45 | 1493.88 |
| small-world | wasm | command | 1 | 1.29 | 2.06 | 0.00 | 22.33 | 2174.97 |
| small-world-away | native | command | 1 | 0.00 | 0.00 | 0.95 | 6.18 | 1496.95 |
| small-world-away | wasm | command | 1 | 1.32 | 1.99 | 0.00 | 22.06 | 2195.35 |
| dense-192 | native | command | 1 | 0.00 | 0.00 | 1.06 | 82.78 | 32094.30 |
| dense-192 | wasm | command | 1 | 2.45 | 2.11 | 0.00 | 161.87 | 47234.00 |
| gameplay-30 | native | command | 1 | 0.00 | 0.00 | 0.93 | 6.60 | 606.19 |
| gameplay-30 | wasm | command | 1 | 1.20 | 2.02 | 0.00 | 21.61 | 764.81 |
| gameplay-100 | native | command | 1 | 0.00 | 0.00 | 0.96 | 21.72 | 2122.32 |
| gameplay-100 | wasm | command | 1 | 0.68 | 2.17 | 0.00 | 51.68 | 2742.85 |
| gameplay-192 | native | command | 1 | 0.00 | 0.00 | 1.23 | 76.61 | 8691.51 |
| gameplay-192 | wasm | command | 1 | 2.37 | 2.04 | 0.00 | 157.02 | 11353.36 |
| scale-008 | native | command | 1 | 0.00 | 0.00 | 0.94 | 3.70 | 1354.45 |
| scale-008 | wasm | command | 1 | 1.26 | 2.05 | 0.00 | 16.38 | 1948.80 |
| scale-016 | native | command | 1 | 0.00 | 0.00 | 1.34 | 6.65 | 2559.07 |
| scale-016 | wasm | command | 1 | 0.66 | 2.09 | 0.00 | 22.78 | 3771.20 |
| scale-032 | native | command | 1 | 0.00 | 0.00 | 0.96 | 13.30 | 5032.94 |
| scale-032 | wasm | command | 1 | 1.06 | 2.00 | 0.00 | 34.94 | 7564.01 |
| scale-064 | native | command | 1 | 0.00 | 0.00 | 1.00 | 26.39 | 10260.73 |
| scale-064 | wasm | command | 1 | 0.68 | 2.06 | 0.00 | 58.36 | 14957.59 |
| scale-096 | native | command | 1 | 0.00 | 0.00 | 1.01 | 39.86 | 15769.07 |
| scale-096 | wasm | command | 1 | 2.54 | 2.09 | 0.00 | 83.65 | 22479.04 |
| scale-128 | native | command | 1 | 0.00 | 0.00 | 1.11 | 58.52 | 20722.68 |
| scale-128 | wasm | command | 1 | 0.77 | 2.19 | 0.00 | 107.75 | 30711.80 |
| scale-192 | native | command | 1 | 0.00 | 0.00 | 1.08 | 81.08 | 32016.33 |
| scale-192 | wasm | command | 1 | 2.83 | 2.06 | 0.00 | 161.14 | 47268.83 |
| ultra-64 | native | command | 1 | 0.00 | 0.00 | 1.03 | 70.19 | 83248.95 |
| ultra-64 | wasm | command | 1 | 2.72 | 4.03 | 0.00 | 138.50 | 125507.03 |
| ultra-64-conditions | native | command | 1 | 0.00 | 0.00 | 1.11 | 84.11 | 98129.69 |
| ultra-64-conditions | wasm | command | 1 | 4.62 | 2.14 | 0.00 | 165.27 | 151798.16 |
| dense-64 | wasm | command | 2 | 0.69 | 2.06 | 0.00 | 57.23 | 14712.71 |
| dense-64 | native | command | 2 | 0.00 | 0.00 | 1.07 | 26.46 | 10015.28 |
| eight-hubs | wasm | command | 2 | 1.12 | 2.03 | 0.00 | 24.98 | 2731.21 |
| eight-hubs | native | command | 2 | 0.00 | 0.00 | 0.95 | 7.98 | 1830.31 |
| eight-hubs-away | wasm | command | 2 | 1.13 | 2.37 | 0.00 | 24.89 | 2702.38 |
| eight-hubs-away | native | command | 2 | 0.00 | 0.00 | 0.93 | 7.83 | 1823.28 |
| five-hubs | wasm | command | 2 | 1.07 | 2.04 | 0.00 | 21.01 | 2011.65 |
| five-hubs | native | command | 2 | 0.00 | 0.00 | 0.90 | 6.03 | 1372.53 |
| small-world | wasm | command | 2 | 1.11 | 2.06 | 0.00 | 22.05 | 2195.58 |
| small-world | native | command | 2 | 0.00 | 0.00 | 0.96 | 6.21 | 1485.76 |
| small-world-away | wasm | command | 2 | 1.11 | 2.07 | 0.00 | 23.79 | 2215.38 |
| small-world-away | native | command | 2 | 0.00 | 0.00 | 1.05 | 6.39 | 1485.97 |
| dense-192 | wasm | command | 2 | 2.63 | 2.04 | 0.00 | 161.55 | 47315.11 |
| dense-192 | native | command | 2 | 0.00 | 0.00 | 1.21 | 80.47 | 32094.97 |
| gameplay-30 | wasm | command | 2 | 1.14 | 2.13 | 0.00 | 22.02 | 789.91 |
| gameplay-30 | native | command | 2 | 0.00 | 0.00 | 0.99 | 6.30 | 621.29 |
| gameplay-100 | wasm | command | 2 | 0.67 | 2.09 | 0.00 | 52.07 | 2720.35 |
| gameplay-100 | native | command | 2 | 0.00 | 0.00 | 1.05 | 22.10 | 2123.15 |
| gameplay-192 | wasm | command | 2 | 2.49 | 2.16 | 0.00 | 157.63 | 11239.30 |
| gameplay-192 | native | command | 2 | 0.00 | 0.00 | 1.02 | 79.52 | 8653.69 |
| scale-008 | wasm | command | 2 | 1.37 | 2.14 | 0.00 | 16.52 | 1957.75 |
| scale-008 | native | command | 2 | 0.00 | 0.00 | 0.94 | 3.63 | 1344.27 |
| scale-016 | wasm | command | 2 | 0.67 | 1.98 | 0.00 | 22.28 | 3750.94 |
| scale-016 | native | command | 2 | 0.00 | 0.00 | 0.97 | 6.88 | 2561.57 |
| scale-032 | wasm | command | 2 | 1.08 | 2.16 | 0.00 | 34.72 | 7580.38 |
| scale-032 | native | command | 2 | 0.00 | 0.00 | 0.97 | 13.05 | 5047.62 |
| scale-064 | wasm | command | 2 | 0.81 | 2.08 | 0.00 | 58.59 | 14952.62 |
| scale-064 | native | command | 2 | 0.00 | 0.00 | 1.06 | 26.36 | 10143.25 |
| scale-096 | wasm | command | 2 | 2.80 | 2.05 | 0.00 | 84.06 | 22839.90 |
| scale-096 | native | command | 2 | 0.00 | 0.00 | 1.01 | 40.26 | 15399.92 |
| scale-128 | wasm | command | 2 | 0.87 | 2.12 | 0.00 | 106.91 | 30596.69 |
| scale-128 | native | command | 2 | 0.00 | 0.00 | 1.00 | 52.26 | 20954.85 |
| scale-192 | wasm | command | 2 | 2.20 | 2.21 | 0.00 | 161.87 | 47152.63 |
| scale-192 | native | command | 2 | 0.00 | 0.00 | 1.07 | 78.41 | 31928.60 |
| ultra-64 | wasm | command | 2 | 6.02 | 2.14 | 0.00 | 141.77 | 124364.98 |
| ultra-64 | native | command | 2 | 0.00 | 0.00 | 1.03 | 69.96 | 83025.70 |
| ultra-64-conditions | wasm | command | 2 | 5.40 | 2.15 | 0.00 | 164.56 | 152933.00 |
| ultra-64-conditions | native | command | 2 | 0.00 | 0.00 | 1.11 | 85.49 | 98204.24 |
| dense-64 | native | snapshot | 1 | 0.00 | 0.00 | 0.98 | 26.57 | 75419.26 |
| dense-64 | wasm | snapshot | 1 | 0.74 | 2.18 | 0.00 | 58.11 | 83177.99 |
| eight-hubs | native | snapshot | 1 | 0.00 | 0.00 | 1.04 | 8.23 | 15036.61 |
| eight-hubs | wasm | snapshot | 1 | 1.21 | 2.01 | 0.00 | 25.42 | 16634.33 |
| eight-hubs-away | native | snapshot | 1 | 0.00 | 0.00 | 0.94 | 8.00 | 14987.80 |
| eight-hubs-away | wasm | snapshot | 1 | 1.22 | 2.04 | 0.00 | 24.90 | 16418.71 |
| five-hubs | native | snapshot | 1 | 0.00 | 0.00 | 0.90 | 6.05 | 11299.43 |
| five-hubs | wasm | snapshot | 1 | 1.09 | 2.05 | 0.00 | 20.86 | 12456.08 |
| small-world | native | snapshot | 1 | 0.00 | 0.00 | 0.98 | 6.38 | 12154.80 |
| small-world | wasm | snapshot | 1 | 1.18 | 2.05 | 0.00 | 21.70 | 13222.31 |
| small-world-away | native | snapshot | 1 | 0.00 | 0.00 | 0.96 | 6.36 | 12042.66 |
| small-world-away | wasm | snapshot | 1 | 1.15 | 2.04 | 0.00 | 21.95 | 13207.21 |
| dense-192 | native | snapshot | 1 | 0.00 | 0.00 | 1.11 | 80.32 | 229517.85 |
| dense-192 | wasm | snapshot | 1 | 2.49 | 2.09 | 0.00 | 162.38 | 255276.97 |
| gameplay-30 | native | snapshot | 1 | 0.00 | 0.00 | 1.05 | 6.43 | 16203.48 |
| gameplay-30 | wasm | snapshot | 1 | 1.30 | 2.51 | 0.00 | 22.32 | 16982.37 |
| gameplay-100 | native | snapshot | 1 | 0.00 | 0.00 | 1.01 | 21.73 | 60608.30 |
| gameplay-100 | wasm | snapshot | 1 | 0.85 | 2.12 | 0.00 | 51.73 | 63776.69 |
| gameplay-192 | native | snapshot | 1 | 0.00 | 0.00 | 1.13 | 75.56 | 234593.84 |
| gameplay-192 | wasm | snapshot | 1 | 3.67 | 2.64 | 0.00 | 157.04 | 249368.63 |
| scale-008 | native | snapshot | 1 | 0.00 | 0.00 | 1.01 | 3.64 | 9260.32 |
| scale-008 | wasm | snapshot | 1 | 1.11 | 2.17 | 0.00 | 16.84 | 10325.36 |
| scale-016 | native | snapshot | 1 | 0.00 | 0.00 | 1.46 | 6.83 | 18499.35 |
| scale-016 | wasm | snapshot | 1 | 1.17 | 2.26 | 0.00 | 23.13 | 20608.51 |
| scale-032 | native | snapshot | 1 | 0.00 | 0.00 | 1.02 | 13.28 | 37300.87 |
| scale-032 | wasm | snapshot | 1 | 1.29 | 2.00 | 0.00 | 35.11 | 41221.83 |
| scale-064 | native | snapshot | 1 | 0.00 | 0.00 | 1.07 | 26.70 | 75712.48 |
| scale-064 | wasm | snapshot | 1 | 0.75 | 2.08 | 0.00 | 58.57 | 83669.48 |
| scale-096 | native | snapshot | 1 | 0.00 | 0.00 | 1.04 | 40.99 | 114832.78 |
| scale-096 | wasm | snapshot | 1 | 2.85 | 2.45 | 0.00 | 83.40 | 125604.52 |
| scale-128 | native | snapshot | 1 | 0.00 | 0.00 | 0.99 | 56.04 | 154685.82 |
| scale-128 | wasm | snapshot | 1 | 0.74 | 2.04 | 0.00 | 108.12 | 168741.69 |
| scale-192 | native | snapshot | 1 | 0.00 | 0.00 | 1.02 | 80.49 | 230791.12 |
| scale-192 | wasm | snapshot | 1 | 2.41 | 2.17 | 0.00 | 163.33 | 253775.23 |
| ultra-64 | native | snapshot | 1 | 0.00 | 0.00 | 1.12 | 70.69 | 374960.09 |
| ultra-64 | wasm | snapshot | 1 | 5.88 | 2.13 | 0.00 | 139.38 | 429040.41 |
| ultra-64-conditions | native | snapshot | 1 | 0.00 | 0.00 | 1.96 | 85.40 | 450400.13 |
| ultra-64-conditions | wasm | snapshot | 1 | 1.00 | 3.64 | 0.00 | 162.00 | 521572.15 |
| dense-64 | wasm | snapshot | 2 | 0.74 | 2.17 | 0.00 | 56.95 | 83267.96 |
| dense-64 | native | snapshot | 2 | 0.00 | 0.00 | 1.76 | 26.33 | 75506.09 |
| eight-hubs | wasm | snapshot | 2 | 1.17 | 1.97 | 0.00 | 24.62 | 16312.69 |
| eight-hubs | native | snapshot | 2 | 0.00 | 0.00 | 0.96 | 8.21 | 14969.19 |
| eight-hubs-away | wasm | snapshot | 2 | 1.15 | 2.06 | 0.00 | 24.87 | 16449.02 |
| eight-hubs-away | native | snapshot | 2 | 0.00 | 0.00 | 1.00 | 7.64 | 14805.28 |
| five-hubs | wasm | snapshot | 2 | 1.31 | 2.07 | 0.00 | 21.28 | 12333.25 |
| five-hubs | native | snapshot | 2 | 0.00 | 0.00 | 1.01 | 6.08 | 11431.35 |
| small-world | wasm | snapshot | 2 | 1.20 | 2.03 | 0.00 | 22.64 | 13321.78 |
| small-world | native | snapshot | 2 | 0.00 | 0.00 | 0.95 | 6.27 | 12165.08 |
| small-world-away | wasm | snapshot | 2 | 1.08 | 1.98 | 0.00 | 21.64 | 13297.21 |
| small-world-away | native | snapshot | 2 | 0.00 | 0.00 | 0.93 | 6.29 | 11949.70 |
| dense-192 | wasm | snapshot | 2 | 2.39 | 2.11 | 0.00 | 162.34 | 253390.49 |
| dense-192 | native | snapshot | 2 | 0.00 | 0.00 | 1.06 | 79.29 | 229512.55 |
| gameplay-30 | wasm | snapshot | 2 | 1.13 | 2.05 | 0.00 | 21.92 | 17029.12 |
| gameplay-30 | native | snapshot | 2 | 0.00 | 0.00 | 0.98 | 6.34 | 16048.42 |
| gameplay-100 | wasm | snapshot | 2 | 0.67 | 2.03 | 0.00 | 51.24 | 63836.43 |
| gameplay-100 | native | snapshot | 2 | 0.00 | 0.00 | 1.04 | 22.12 | 60639.13 |
| gameplay-192 | wasm | snapshot | 2 | 2.46 | 2.12 | 0.00 | 155.99 | 248426.97 |
| gameplay-192 | native | snapshot | 2 | 0.00 | 0.00 | 1.04 | 75.19 | 235573.58 |
| scale-008 | wasm | snapshot | 2 | 1.19 | 2.09 | 0.00 | 16.04 | 10237.79 |
| scale-008 | native | snapshot | 2 | 0.00 | 0.00 | 0.95 | 3.75 | 9317.89 |
| scale-016 | wasm | snapshot | 2 | 0.68 | 2.03 | 0.00 | 22.35 | 20483.81 |
| scale-016 | native | snapshot | 2 | 0.00 | 0.00 | 1.34 | 6.82 | 18833.74 |
| scale-032 | wasm | snapshot | 2 | 1.26 | 2.35 | 0.00 | 35.02 | 41417.53 |
| scale-032 | native | snapshot | 2 | 0.00 | 0.00 | 1.03 | 13.11 | 37625.90 |
| scale-064 | wasm | snapshot | 2 | 0.85 | 2.11 | 0.00 | 57.87 | 83320.18 |
| scale-064 | native | snapshot | 2 | 0.00 | 0.00 | 1.04 | 26.24 | 75153.91 |
| scale-096 | wasm | snapshot | 2 | 2.40 | 2.18 | 0.00 | 83.60 | 125471.06 |
| scale-096 | native | snapshot | 2 | 0.00 | 0.00 | 1.07 | 39.25 | 114193.96 |
| scale-128 | wasm | snapshot | 2 | 0.81 | 2.04 | 0.00 | 107.11 | 168986.42 |
| scale-128 | native | snapshot | 2 | 0.00 | 0.00 | 1.07 | 51.94 | 152628.97 |
| scale-192 | wasm | snapshot | 2 | 2.43 | 2.11 | 0.00 | 160.85 | 252459.69 |
| scale-192 | native | snapshot | 2 | 0.00 | 0.00 | 1.12 | 79.41 | 229746.31 |
| ultra-64 | wasm | snapshot | 2 | 2.22 | 3.36 | 0.00 | 137.69 | 429430.03 |
| ultra-64 | native | snapshot | 2 | 0.00 | 0.00 | 1.31 | 71.56 | 374340.46 |
| ultra-64-conditions | wasm | snapshot | 2 | 1.01 | 3.51 | 0.00 | 164.84 | 520639.63 |
| ultra-64-conditions | native | snapshot | 2 | 0.00 | 0.00 | 1.96 | 84.09 | 452917.36 |

Source: 30acf90ef448e39debd231471639a59b1029e17c; input hash: 07cb6d4fd91464b67e147fac285454bf814c4a844d3cf0dc399ec9915cd70a11; raw results and frozen bundle: `.out/engine/benchmark/`.


## Historická měření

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
