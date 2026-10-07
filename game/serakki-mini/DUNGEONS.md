# Serakki Mini — paralelní dungeony

## Zadání a autorizace

Uživatel 6. 10. 2026 výslovně požádal založit paralelní chaty, každý pro jeden dungeon, průběžně koordinovat společné úpravy a nechat je implementovat přímo do hry. Tato vlákna mohou psát manažerovi, sourozencům a Images ohledně této práce; MCP nálezy smějí posílat do MCP chatu. Uživatel může jednotlivým chatům dávat další nápady. Ty mají přednost a důležité změny hlásit manažerovi.

Manažer: **Serakki Mini**, local `01a10d41-5847-7551-b810-0fa7b9ece2a6`.
Images: local `01a0b4f4-337c-7711-885d-1a34cad60888`.
MCP nálezy: local `01a10d62-fab3-7262-abfc-0e114eaa653e`.
Před spoléháním na jiné vlákno načíst jeho aktuální obsah přes read_thread. Když pošleš zprávu, uveď vlastní dungeon, potřebu a přesné UID/Space; nenahrazuj tím lidské zadání.

## Vlastnictví

Všechny chaty pracují v témže checkoutu `/Users/marekhanzal/Project/marek-hanzal/serakki`, na projektu `game/serakki-mini`. Žádné nové worktrees, žádné změny enginu, žádné commity/push bez žádosti uživatele. Nezahazovat ani nestagovat cizí práci.

| Dungeon | Vyhrazené Spaces | Vstupní Artwork ve velké Serakki | Primární návaznost |
| --- | --- | --- | --- |
| Colour Galleries — manažer | 2–4 | nr0vsi71rhd63e50snfan39j | Architect Keystone + Gallery Survey |
| Ruined Observatory | 10–19 | isuyczidv71oov57sccxps17 | Ancient Drawing Compass |
| Sunken Cistern | 20–29 | l6czcqtl3cwdek1u9nn83h1i | vlastní nález pro archeologa |
| Abandoned Mine | 30–39 | dl0txyekft8j53tza1f7owni | vlastní nález a menší hmotná odměna |
| Overgrown Shrine | 40–49 | bgpinkyr9rf4u7vz42rbc1wz | Architect Crystal Heart |
| Forgotten Library | 50–59 | fnizc67s7lbo2w6hk9cyzo5v | vlastní nález / poznání |
| Haunted Castle | 60–69 | xl6k87gjcglvfljlztvc0n5a | vlastní nález; hravý dungeon s entitou |
| Underworld | 70–79 | nový levitující vír bez rámu | skrytý vedlejší objev Ghost + Magpie, mimo archeologa |

Aktuální uživatelské upřesnění: žádná povinná trojice komnat, délka i složitost se mají lišit podle nápadu. Může stačit jediná místnost s několika tematicky nově nakreslenými rekvizitami; delší dungeon je také možný. Počet komnat není cíl ani prostředek natahování hry. Rezervovaný blok je maximum pro nekolidující adresy, nikoli požadavek ho naplnit. Každý autor vlastní nové Itemy, nové Templates, importované nové resource UID a svou tematickou MCP poznámku. Vytvořená UID hned evidovat, neřídit vlastnictví pouhým názvem.

Manažer vlastní tutorial Space 0, hub Space 1, Colour Galleries, Ancient Architect, budoucí Archaeologist, společné položky a globální navigační mapu. Žádný nový dungeon zatím nedávat zdarma na hub. Vytvořit jeho vlastní vstupní Item a odevzdat UID manažerovi; napojí jej jako odhalovanou odměnu archeologa. Finální návrat vede do hubu, ostatní návraty o jednu komnatu zpět; během vnitřního puzzle není přímý únik autonomních entit do hubu žádoucí.

Globální start.spaces registruje manažer na základě přesného seznamu Space → Template UID. Autor může tvořit své Templates, ale nesmí nahrazovat celý game.json, start nebo templates z historického snapshotu. Staré Spaces 0–4 a jejich obsah nepřepisovat.

Existující Itemy (nástroje, Ghost, koule, podstavce, architekt atd.) se pouze čtou a používají. Potřebný nový merge do společného nástroje poslat manažerovi jako přesnou aditivní změnu (zdroj UID, cíl UID, action/effect/result/outcome). Manažer ji integruje bez ztráty ostatních větví. Nové entity mohou mít vlastní samostatné varianty, ale nekopírovat zbytečně celé staré systémy.

Výslovná delegace pro Underworld: autor smí v přiděleném slotu přidat pouze nové merge větve na Gallery Ghost `am94qd89s6t40uvvbafeqq5a` a Ghost With Red Orb `futmqfyc3283m9u0bxmg4zx3`; ostatní chování zachovat. Ghost → živá Magpie vytvoří Grim + nový vír na místě setkání, bez navigace hráče; nesený klíč a koule fyzicky vypadnou. Big Grim Reaper Item `bpm5udeivrvd39122nmndehq` je zdrojem obrázku, nikoli povinnou sadou převzatých mechanik. Nové start.spaces 70–79 smí tentýž autor registrovat aditivně po fresh read v přiděleném slotu. Žádný bezplatný startovní vstup ani zásah do archeologa. Hravé podsvětí bez gore/strachu; malá funkční V1 s jack-o’-lanternem, potom společné rozšíření.

## Rozměry map a dekorace — aktuální zadání

Colour Galleries: první komnata nabízí Stone (5,4) vedle Paint Barrels (4,4) místo volné Red Orb. Stone → původní soudky spotřebuje kámen a vydá jednu červenou kouli; stejný recept zůstává ve třetí komnatě. Druhá komnata má kámen (8,0) vedle Yellow Paint Barrels (7,0): kámen → jedna žlutá. Modrý štětec (2,0) → plátno (3,0) → jedna modrá koule + špinavý štětec; kýbl napravo (4,0) jej omyje na čistý a sám zůstane špinavý. Čistý štětec → soudky → modrý štětec. Další oplachování v dirty kýblu je možné; špína na kýblu nemizí. Modrá+žlutá → zelená → stojan → portál pokračují. Finální proof 37 typed SUCCESS: tři celé cykly bez duplikace štětce, skutečný průchod do Space 4, jediný navigační fixture, reset/default. Aktuální UID/artwork mapa v poznámce 4fc1d004-c170-479f-b708-022752a10f51; všechny nové obrázky pocházejí z Big a zbytek barev je připravený pouze v jeho poolu.

Colour Galleries (Root): obdélníkové Templates Space 2 **7 × 5**, Space 3 **9 × 5**, Space 4 **9 × 6**. Portály, výstupy a zkratky zachované; arrival centra volná. Průchod před zapojením rekvizit: 62 typed SUCCESS včetně stavby dílny a odměn, se šesti cheatovanými nástrojovými/materiálovými fixtures; nejde o replay celého tutorialu. Nová vlastní výzdoba (soudky barev, malířský stojan, mozaika) je dokončená přes Images → Big → Mini, AVIF a metadata byteově totožné. Každá komnata má čtyři různě sestavené tematické rekvizity, některé již interaktivní; 26 / 35 / 43 volných buněk (v Pigments přibyl mycí kýbl). Finální vizuální kontrola všech tří komnat: 19 typed SUCCESS, dva navigační portal fixtures, reset/default cleanup; podrobná UID mapa a proofy v poznámce 0404a3b6-fbbe-4385-b6d9-d04684e05084.

Úvodní rodina portálu má společné jantarové artworky, **byte po bytu stejné v Big i Mini**, včetně názvů v metadatech:

| Stav | Big Artwork | Mini Artwork |
| --- | --- | --- |
| Open | `hfwivbu72okkh96ddiov1tvh` | `hk4e8ywhk9rw8xfza8wgc78x` |
| Boarded | `z8w67qdhzvszmbny42ozxlgg` | `grol7qjhhsllafrqzg981kho` |
| Partly Unboarded | `zdfl63b0io663ipq9bp7qhki` | `droxjgcidk1lnnvodlwuog11` |

Boarded/Partly/Open používají svou variantu; Burning zachovává samostatný fire overlay nad novým Boarded. Return Portal a Underworld Return sdílejí nový Open, včetně tří ručních line icons. Navigace, merge, Item/Line UID, Templates a ostatní chování beze změny. Big má tuto rodinu v artwork poolu, žádný jeho Item se nemění. Všechny tři nativní PNG individuálně prohlédnuté, 1254 × 1254 / native alpha; skutečný Board screenshot všech šesti variant prošel. Jen dočasné vizuální fixtures, po kontrole reset/default. Validace obou projektů bez chyb; Mini má 15 warnings (12 stávajících + tři původní tyrkysové artworky nyní nepoužité). Staré resource soubory zachované. Exact source/byte/runtime evidence `amber-portal-source-runtime-proof.json` v Root artifacts ze 7. 10.; nezávislé RO review bez P1/P2.

Úvodní Space 0 (Template `1ddb68e4-065e-4d57-8430-41505811798c`) je **13 × 7**. Zatlučený jantarový portál stojí vpravo uprostřed (12,3), rovnou přenosný Inventory batoh vlevo na (3,3). Starter Tool Backpack a jeho Unpack jsou odstraněné; původní artwork zůstává v katalogu. Nový lesní border tvoří 35 instancí existujícího Tree na okrajích kromě portálu, bez nové definice nebo změn stromových interakcí. Váza je přesunutá dovnitř na (1,4); ostatní zdroje, straka, cedule i dekorace zachované. Celkem 48 placements / 43 volných buněk, arrival (6,3) volný. Skutečný screenshot/proof intro-forest-border-proof.json, 7 typed SUCCESS a reset/default; všechny Item files a artworky přesně zachované. Starší geometrický a ruční-interakční proof je v `intro-layout-source-proof.json`/`intro-layout-runtime-proof.json`; nový start s naplněným Inventory ověřuje proof uvedený níže.

Straka a klíčová straka → Empty Wooden Crate vytvoří stejnou stojící Magpie In Wooden Crate; klíčová pustí 1 klíč vedle bedýnky. Po 5 s straka sama vyskočí: vrátí se prázdná bedýnka a běžná straka bez dalšího klíče. Ruční Default Let The Magpie Out dovolí stejné vypuštění dřív a zruší původní časovač. Nový artwork je přesně v Big i Mini. Na původní startovní dvojici bez fixtures ověřen merge, opakování bez kopírování klíče, expirace i ruční vypuštění bez pozdější duplicity. Podrobnosti v poznámce 11f4101d-4ffe-4411-8386-16d8c9701396.

Sdílená grafika switchů je připravená ve velké Serakki, zatím bez Mini Itemů a puzzle zapojení. Dvoupolohová fantasy páka: OFF `ma26y7ftnmi4qljqnz8q134r`, ON `kt1enybzdcvkyxandvba46jj`; třípolohová: vlevo `zyvc5jyt8lz2xb06har8mk76`, střed `p6owf5621pymgg02ghgim8rp`, vpravo `ngr5gwkij08c2vs77neefmvy`. Všech 5 artworks 1254 × 1254 / native alpha / bez textu, individuálně vizuálně ověřeno. Dvoupolohová páka má růžovou hranatou základnu a kontrolku; třípolohová krémový kulatý podstavec. Převzít do Mini po dedupe až při konkrétním puzzle grantu; žádné další kreslení stejných stavů. Autor může použít přítomnost výsledného ON/pozičního Itemu v action pravidlech pro job; gate není automatický transport ani spotřeba switchu.

Homeland (hub Space 1, Template `ocorn4h6vnhdzj601ydz39h8`) je **15 × 8**. Volná sada Axe, Hand Saw, Pickaxe a Stone Chisel byla odstraněna: hráč přinese svou výbavu v batohu z tutorialu. Všechny ostatní buňky zachované, včetně pěti dekorací (lavička, kukaččí hnízdo, dvě vázy a bedna). Celkem 12 placements / 108 volných buněk, authored arrival (7,4) volný. Artwork Inventory zůstává konzistentní se starterem: Big `zs33px3ne4aw333umy8ehwkx` → Mini `u1ctpwcx8pkxpd7ddxek62vd`, včetně Default Line ikony.

Přenosný Inventory `ixv4v4myln8bktpyo6h8nt3p` na startu rovnou drží čtyři původní nástroje a úvodní papír. Jeho stávající owner Template `v1dkyp2kgsp1wzcsczw9q770` zůstává **7 × 5**; Inventory Window `fgiqj2lpusuajmymdanyree3` zůstává na (3,2), výbava je v řadě (1,1) až (5,1): Axe, Hand Saw, Pickaxe, Inspired Stone Chisel, A Note For The Road. Šest počátečních objektů / 29 volných buněk. Description batohu vysvětluje Open Backpack, výhoz věcí oknem, Return Outside, opětovné balení a převoz portálem. První otevření inicializuje pokoj; další návštěvy zachovají stejné instance a neobnovují odebranou výbavu. Okno vyhazuje věci i vrací hráče do `previous`. Batoh přes portál zachová svou identitu, pokoj i obsah. Nový přirozený průchod bez cheatů: 37 úspěšných typed kroků, dva prohlédnuté skutečné screenshoty, vyndání/návrat/balení, reopen bez duplikace, otevření portálu krumpáčem, převoz do hubu a výhoz stejné pily tam. Cleanup reset/default prošel; všechny Artwork bytes/metadata zachované. Validace 0 chyb / 15 upozornění. Proofy `packed-start-source-proof.json` a `packed-start-runtime-proof.json` v Root artifacts ze 7. 10. Toto vlastní Root, dungeon autoři počáteční výbavu ani Inventory nemění.

Uživatel 7. 10. 2026 zrušil předchozí požadavek na čtvercové Boardy všude v Mini. Místnosti mohou mít různé proporce, zejména obdélníky do šířky pro široké monitory. Čtverec může zůstat, kde odpovídá obsahu; žádný jednotný poměr ani povinná velikost. Rozměry zapisovat jako šířka × výška. Využít skupiny rekvizit, asymetrii a volné prostory, aby místnosti nepůsobily stejně a sterilně. Zachovat funkční vzdálenosti, čitelné přechody a dost volných buněk pro spawn, návraty a fyzické vedlejší produkty. Nejde o změnu schématu enginu nebo zavedení nepravidelných Boardů.

Kreslit více vlastní tematické výzdoby, aby svět nebyl repetitivní; existující artwork reuse je přípustný jako doplněk. Čistě pasivní tematické dekorace jsou povolené; nepotřebují puzzle/merge/job jen proto, aby ospravedlnily obrázek. Autoři mohou objednat malou dávku vlastních dekorací přes Images a umístit je do svých komnat. Nezaplnit kapacitu ani blokovat autonomní pohyb; zbytečně neduplikovat sdílené definice. Každý autor ověří vlastní mapy a základní průchod po doplnění dekorací.

Současná malá dekorativní fronta se automaticky nerozšiřuje o nové rozměry. Autoři připraví read-only návrhy půdorysu a přesných nutných přesunů buněk včetně dopadů na arrival, dosahy, pohyb a output kapacitu. Layout zápisy dostanou další konkrétní slot od Rootu. Neprovádět plošný převod všech místností na stejný obdélník ani mazat dokončené dekorace.

Historická čtvercová vlna před novým upřesněním měla všech 20 Templates i fallback čtvercových; není to trvající omezení. Původní Homeland/fallback 13 × 13 (hub nyní 15 × 8, fallback zůstává 13 × 13), tutorial 9 × 9 (nyní 13 × 7), galerie 5 × 5 / 7 × 7 / 7 × 7, Observatory/Library/Castle 7 × 7, Shrine 9 × 9, Cistern/Mine 5 × 5 a nový Underworld 5 × 5 / 5 × 5. Root před přidáním Underworld přesným porovnáním vůči `5b28ef48d` ověřil původní game.json: pouze změny rozměrů, všechny placements, Item UID, názvy, start assignments a ostatní config zachované. Underworld poté přidal právě dvě mapy70/71, všechny původní18placements/start zachované; oba Ghosty zachovaly každé původní pole/větev a přidaly po čtyřech delegovaných merge. Source proofy: `mini-square-source-proof.json` a `mini-underworld-source-proof.json` v Codex `visualizations/2026/10/06/01a10d41-5847-7551-b810-0fa7b9ece2a6/`. Nové square-only screenshoty Castle/Shrine nebyly provedené kvůli zamčenému macOS. Castle má funkční nav/motion/bounds proof; Shrine pouze data proof a typed cleanup, bez runtime nav/bounds PASS. Root tento rozměrový rozsah přijímá, nové Underworld interakce a dekorativní vizuály vyžadují pozdější vlastní kontrolu.

Sloty této vlny uděluje Root; pořadí square-only dávek Observatory → Library → Castle → Shrine, podle připravenosti i malé dekorativní dávky Cistern/Mine a nový Underworld. Do přidělení slotu pouze read-only návrh, kreslení a vlastní Notes. Volný lock není povolení mutovat. Images smí kreslit souběžně, importy Big/Mini rovněž pod domluveným slotem. Každé předání vyžaduje výslovné RELEASED/READY hlášení Rootu.

Root výslovně předautorizoval pouze čtyři square-only sloty v uvedeném pořadí: Observatory má první grant, každý další se aktivuje až po konkrétním RELEASED svého předchůdce po odstranění jeho lease. Předchůdce oznamuje předání Rootu i přesnému následníkovi. Tato podmíněná delegace dovoluje resize + focused smoke/validation, nikoli importy, nové dekorativní Itemy nebo jiné mechaniky. Shrine po posledním slotu vrací řízení Rootu; žádná další dávka se tím automaticky nepovoluje.

Následující dva granty Root také výslovně podmíněně udělil: Shrine square-only RELEASED předává i Images. Images smí poté, až má všech osm prohlédnutých nativně průhledných Underworld artworků, získat lease a importovat pouze tuto dávku do Big; předá skutečnou mapu subject → Big UID → native path a po odstranění lease oznámí UNDERWORLD ART RELEASED Rootu i autorovi Underworld. Teprve tím se aktivuje Underworld V1 content slot: vlastní Big→Mini importy, nové Itemy/Templates/start70/71, delegované Ghost merge, funkční a vizuální proof/review, vlastní Notes a závěrečné UNDERWORLD CONTENT RELEASED Rootu. Ostatní dekorativní importy ani další společné zásahy se těmito granty nepovolují. Chyba nebo cizí lease znamená hlášení Rootu, nikoli předání nejistého stavu.

Underworld CONTENT RELEASED: 12 vlastních Itemů, 10 importovaných artworků (11 použitých), dvě5×5 Templates70/71, osm nových Ghost merge větví. Entry `pnwcu8v3xilh1eajdyeehr4t`, Grim `k55bangjscx7y142v9tq8ij6`, Template70 `d9de1t0x98u12ggrguh32ooc`, Template71 `bvseyllzwz16qmiq5sol9nak`. Úplné mapy/provenance/source assertions: Codex `visualizations/2026/10/06/01a1129f-8837-7220-a40b-aa3745c629c6/underworld-map.json`, `underworld-artwork-provenance.json`, `underworld-structural-proof.json`. Autor i Root source validate0errors/11knownwarnings, diffPASS, samostatné finální ROreview bezP1/P2. Actual runtime/visual proof ZATÍM NEPROVEDEN: celý první mutating batch odmítnut při input admission, korektní následný read-only request timeout, žádná vlastní fixture/job. CUA autor i Root potvrzuje zamčený Mac. Lease uvolněný; nový PROBE slot až po ručním odemčení a výslovném grant Roota, žádné nové content mutace do té doby. Vlastní aktuální Note `ce631253-ed8b-4fe9-b908-ab416692f595`.

## První milník každého chatu

1. Načíst AGENTS.md, MCP knowledge, tuto dohodu a tematické poznámky Mini; zkontrolovat otevřený projekt a aktuální data. Zdrojový CLI build připravuje jednou centrálně manažer (argc preview-cli --build -- --help); po jeho potvrzení všichni použijí tutéž čerstvou verzi bez dalšího --build a přečtou přesné editor import help. Souběžné buildy sdílejí .output a jsou zakázané.
2. Prohlédnout svůj skutečný vstupní Artwork a navrhnout konkrétní komnaty, základní hráčský postup, zkratku/vtípek, odměnu a potřebné nové assety. Poslat manažerovi krátký návrh, zvlášť závislosti na ostatních dungeonech a společných Itemech.
3. Začít vytvářet vlastní obsah podle tohoto rámce, průběžně hlásit UID a držet vlastní MCP poznámku aktuální. Na potvrzení uživatele nečekat u běžných implementačních voleb; globální zásah nejdřív dohodnout s manažerem.
4. Odevzdat funkční první verzi, vstup UID, Space/Template mapu, odměny, společné delta požadavky a konkrétní důkaz průchodu. Nehlásit hotovo, když je hotový jen návrh nebo Artwork.

## Herní principy

Cíl celé Mini je přibližně 90 minut; čas tvoří objevování, ne čekání. Jednotlivé dungeony mohou být krátké i delší; žádný povinný čas 8–12 minut ani 2–3 komnaty. Výrobní časy obvykle 0–3 s. Jedna nosná puzzle myšlenka, tematické nové rekvizity a čitelný hint mohou tvořit celý malý dungeon; lehké stupňování a vtip jsou příjemné, ale nevynucovat komplexitu. Neopakovat Colour Galleries pouze s jinou barvou.

Engine je datový: směrové merge, ruční/intervalové/terminační linky, Units, Lifetime, outcome Item/Move/Space/Template a pravidla. Nebudovat fiktivní switche/ploty/AI, které engine nemá. UI simple pro věci s jednou akcí; default pro smysluplný výběr linek. Žádné dlouhé časové zámky. Běžná obnova základních zdrojů zůstává odložená; objevené zkratky mohou přinášet výhodu.

Procházení zachovává Spaces a předměty. Vstupní Item: ruční Default → první vyhrazený Space, receiver Space merge pro posílání předmětů, obojí keep. Komnaty zpět mají pevný číselný cíl, nikoli previous. Neničit Board Template přechodem. Více řešení a zkratky jsou vítané, nemusí být v každém dungeonu. Destruktivní pokus smí stát materiál nebo pohodlnou cestu, nesmí trvale zablokovat povinný postup: alternativní řešení může být místní, v jiném dungeonu nebo společné službě hubu. Autor odevzdá seznam ztrátových bodů a přesná UID potřebná k nápravě.

Společnou záchrannou nabídku vlastní manažer: návrh vetešníka / Market v hubu, nouzové zásoby podle již odkrytých dungeonů a výměna zničené součástky + poplatek za funkční kus. Zatím není implementovaná; autoři na ni nesmí odkazovat jako na fungující řešení. Odhalení dungeonu a dostupnost nápravy nesmějí záviset pouze na tom, zda ještě existuje jeho zničitelný vstup. Přesnou evidenci odhalení, ceník a sklad napojí manažer na archeologa po soupisu potřeb.

Rozhodnutí v dungeonech mohou mít trvající následky na hlavním Boardu. Výsledky nejsou klasifikované jako dobrý / špatný konec: různé cesty mohou dát jiný nález nebo změnit budoucí výrobu, obnovu zdrojů a nabídku nouzových zásob. Uživatelský příklad: vypálená svatyně zkomplikuje obnovu stromů; náhradní semena mohou dávat corrupted strom, který produkuje dřevo i šanci na corruption. Konkrétní časy, ceny, stromy a trvání ještě nejsou zapojené.

Autoři nyní navrhnou následky již existujících rozhodnutí: větev → konkrétní nález nebo důsledek → dopad na hub → možná změna či kompenzace. Nemusí je mít každý dungeon. Globální zapojení vlastní manažer; žádné vlastní konkurenční buff systémy, zásahy do společných Itemů nebo další rendery bez koordinace. Návrh jasně oddělit od současného chování. Dopad nesmí vytvořit neřešitelný softlock ani vydávat opakovaně unikátní odměny.

Vedlejší produkty mají fyzický význam: vyplavený kal, popel, odřezky nebo střepy mohou zůstat na Boardu jako znovupoužitelné Itemy. Změna obrázku nesmí sama magicky odstranit bordel, který činnost uvolnila. Odpad nemusí být terminální: nabídnout další použití, zpracování nebo čitelný pokyn k odklizení / údržbě. Detail a množství mají odpovídat hře a kapacitě místnosti; odpad není povinný za každý merge a úklid nevytváří nekonečnou řadu dalších odpadů. Pro cisternu uživatel navrhl volitelnou lopatu, pokud její autor nemá lepší cestu; současný vodní postup se zatím nemění. Přesné materiály, využití a případné nové společné assety se nejdřív sladí s manažerem.

Schválené a zapojené cisternové sedimenty zachovávají vodní puzzle: po jednom passive Clay z finálního propláchnutí, odkrytí basin a očištění tabulky, celkem tři jednorázové hromádky. Odvoz stávajícími cestami do hubu, žádný magický delete; pumpa a další ekonomické využití zůstávají návrh.

První sdílený Mini Clay už vytvořen: Item `k1ho83wcewultmg8qczb7fc2`, Artwork `r3tw2iqglkavnqto9yxh66xh` (Big source Artwork `vpwwugnuxieso9girmquuvfu`). Passive Item bez Units/Lifetime/linek. Root přebírá další společné použití; ostatní nesmějí vytvářet další kopii definice. Tři cisternové výstupy zapojené a focused proof ověřil počty, zachované převozní identity, nemožnost opakovaného farmení a kapacitní rollback. Nezávislé review bez P1/P2. ROOT následná validace i diff-check Mini prošly bez chyb, stejných 11 upozornění.

Volitelný námět: led z velké Serakki pro krátkou časovou minihru. Ověřené Big artworky: Ice Cube `x3hd72x34mciqvh3af2ofqeu`, Bucket With Ice `wft7bdnvj1kbzp1uu136abar`; samotná dostupnost artworku nepotvrzuje obnovitelnou herní linku. Nejde o povinné rozšíření všech dungeonů. Zdroj ledu musí být opakovaný a dostupný před výzvou, nezávislý na její ledové bráně. Selhání může rozpustit led na vodu / kaluž, nesmí zničit unikátní povinný nález. Navrhované puzzle má uvést dosažitelný další pokus, fyzický výsledek tání a smysluplný časový limit; žádné dlouhé čekání. Zatím není implementované.

Další sdílený námět: roztomilý baculatý, trochu přiblblý pavouček a odklízení pavučin. Images má objednané dva nové samostatné artworky Goofy Little Spider a Cobweb; import nejprve do Big. Manažer vlastní společné Itemy, autoři je nesmějí duplikovat ani objednávat vlastní kopie. Pavučina půjde zapálit hořící loučí: krátký hořící stav se stávajícím fire overlayem, poté Loose Ash; louč se nespotřebuje. Smetátko zachová vlákna jako vedlejší produkt (konkrétní Item ještě nevybraný). Pavouk ani pavučiny zatím nejsou implementované, umístění a četnost tvorby nejsou určené; není to povinná mechanika každého dungeonu.

Svorník, kružítko a srdce opravují architekta. První oprava má zpřístupnit stavbu archeologa; jeho krátké expedice z dungeonových nálezů vydají nové vstupy na hubu. Existující vstup skryje příslušnou nabídku. Loot konce jednoho dungeonu odhaluje další, nikoli přístup ke všem najednou. V1 dungeon smí být jednoduchý, ale stopa musí být skutečný přenositelný Item. Manažer spravuje archeologa a graf odemykání; neimplementovat vlastní konkurenční archeology ani kruhové závislosti. Autorské start.spaces inicializuje komnaty, ale samotný vstup hráči zpřístupní až objevený dungeonový Item.

## Obrázky

Uživatelské upřesnění přechodů: vnitřní cesty smějí mít vlastní tematické, příběhové artworky místo klasických portálů. Schodiště, průlez, kanál, tajná knihovna nebo kořenový oblouk používají stejné Space mechaniky, ale mají vlastní vizuální význam. Artwork musí být dost samostatný a čitelný i pro dekorativní Item bez transportu. Konkrétní vlastní dungeonové přechody sladit s jeho hlavními rekvizitami; smysluplný existující tematický obrázek lze reuse, generické galerijní portály jsou pouze dočasná náhrada. Nové požadavky na grafiku ohlásit, neobjednávat duplicitní rozdělanou sadu.

Styl a import vlastní Images. Nové jedinečné rekvizity/stavy popsat jako malý ucelený batch: přesný subject, každá fáze, zachování geometrie mezi fázemi, čitelnost na malé dlaždici a skutečná nativní alfa. Nezaměňovat průhlednost s checkerboardem ani PNG formát s vizuálním ověřením.

Stavové rekvizity jsou výslovně žádoucí: zhasnutá / rozsvícená, rozbitá / opravená, zanesená / funkční. Stav má být poznat z obrázku a měnit použití nebo postup puzzle. Počet stavů není kvóta; neobjednávat nové fáze bez konkrétní interakce.

Každý dungeon sepíše svůj batch a pošle jej manažerovi. Manažer řadí zakázky do Images, aby souběžné zprávy nepřebíjely rozdělané kreslení. Přímá komunikace s Images je autorizovaná pro dotazy a sladění; nové generovací zadání nejprve zařadit přes manažera. Nepřerušovat uživatelovy přímé objednávky.

Images importuje do game/serakki; autor dungeonové práce prohlédne skutečné soubory a importuje potřebné do Mini přes CLI. Názvy a UID po importu ověřit živým MCP, CLI samo refreshuje katalog. Nikdo nepřepíná otevřený Editor z Mini na velkou Serakki.

## Souběh a krátký zámek Editoru

Native MCP nástroje používat přes mcp__serakki_editor__; dostupné v ALL_TOOLS. Stejnojmenný codex_apps connector může vracet Internal error i když native server funguje. Na chybné/neexistující schema ID použít přesný $ref z odpovědi, nevymýšlet názvy.

Projekt má jednu běžící instanci a jediný živý Board. Obsahové authoring zápisy resetují Board. Revize brání starému zápisu, nikoli resetu cizího testu.

Pro všechny mutující MCP authoring operace, import/rename do Mini, filesystem změny herních zdrojů a každou mutující Board sekvenci použít jeden společný krátký zámek:
`/tmp/serakki-mini-editor-content.lock`.

- Atomické získání: exec mkdir /tmp/serakki-mini-editor-content.lock. Pouze exit 0 znamená vlastnictví.
- Po získání zapsat owner.md dovnitř: chat ID, dungeon, čas UTC a účel. Nepoužívat existenci/čtení jako náhradu atomického mkdir.
- Získat aktuální project/item/template revision teprve uvnitř zámku, přečíst přesný měněný objekt, zachovat ostatní hodnoty a zapsat. Při stale revision čerstvě přečíst a přepočítat změnu; neposílat opakovaně starý patch.
- Běžný authoring držet krátce (jedna logická dávka); při Board průchodu zámek pokrývá celou sekvenci od resetu do úklidu, nejvýše několik minut. Žádné kreslení, čekání na Images, čtení chatů nebo dlouhá analýza uvnitř zámku.
- Při obsazení číst owner.md, dělat nezávislou práci nebo počkat krátce; žádný busy loop a žádné mazání cizího zámku. Opuštěný zámek hlásit manažerovi, který ověří stav vlastníka.
- Když je domluvená konkrétní fronta, volný filesystem zámek neznamená volný slot. I drobná dodatečná oprava po vlastním předání potřebuje nové domluvené okno; nepředbíhat čekajícího autora.
- Vždy uvolnit svůj zámek i po chybě: odstranit přesný vlastní owner.md a rmdir adresáře; nepoužívat rm -rf.
- Notes mají vlastní updatedAtMs guard a Board neresetují; každý upravuje pouze svou poznámku, společnou koordinační poznámku spravuje manažer.
- Samotná read-only MCP/shell čtení zámek nepotřebují; runtime snímek mimo zámek nemusí patřit tvému průchodu.
- Pokrytí zámkem platí i pro manažera. Neřeší souběh více aplikací a není změnou enginu.

## Ověření a hlášení

Kanonické soubory/schéma a strukturované MCP výsledky mají přednost před dojmem z Markdown logu. Z Board batch kontrolovat status, každý step a screenshotPublicationErrors; identitu brát z result.itemId. Enqueue pouze přijme požadavek, teprve tick provede Job. Ověřit spotřebu, počty výsledků, přenos, návrat a opakování bez kopírování odměn podle záměru. Screenshot použít pro vizuální kontrolu assetů.

Pod zámkem lze pro fokus použít cheatované vlastní probe předměty a apply_template svých Spaces; přesně přiznat rozsah tohoto důkazu. Skutečnou dosažitelnost běžnými vstupy ověří společná integrace. Na konci reset a mode default, žádný cizí rozjetý průchod nerušit.

Po vlastní dávce argc game:validate --project game/serakki-mini a git diff --check pro své soubory. Známý baseline k založení práce: 0 chyb, 5 upozornění (batoh/strom bez obnovy, nepoužité Well Fed Roasted Magpie, Homeland Portal, Workshop Portal). Nové chyby/opomenuté reference řešit; cizí souběžnou rozdělanou definici nespravovat bez dohody.

Manažerovi posílat krátká konkrétní hlášení po návrhu, registraci UID, asset batchi, dokončené logické dávce a ověření. Nesypat každou jednotlivou tool odpověď. Vlastní česká MCP poznámka má obsahovat současné chování, UID/Space mapu, závislosti a otevřené body; historické čekání zkomprimovat.

## Stav první koordinace

Centrální zdrojový CLI build dokončil úspěšně; všichni používají CLI bez dalších buildů. Native MCP funguje; svatyně obešla chybu codex_apps connectoru přes native nástroje. Potvrzené směry: observatoř optika a zrcadlená mapa, cisterna vratné vědro a sediment, důl podpěry a fosilie, svatyně živá/vypálená obnova, knihovna katalog a kopírování, hrad světlo/tma a vlastní duchové. Přesný mezi-dungeonový graf není ještě zapojen.

Finální nové obrázky všech šesti dungeonů jsou importované a zapojené v Mini, všechny prohlédnuté jejich autory včetně Board snímků. Přesné Big UID a soubory eviduje `/tmp/serakki-dungeon-artwork-imports.tsv`, Mini mapy jsou v tematických Notes. Původní Images workflow platí dál; případné přímé paralelní kreslení čeká na odpověď uživatele. Žádný aktivní grafický slot/lease.

Start mapy registrované aditivně: původní 0–4, observatoř 10/11, cisterna 20/21, důl 30/31, svatyně 40–42, knihovna 50/51, hrad 60/61. Mapování 12/22 odstraněno pro dvoukomnatové zjednodušení; starý observatorní Template 12 smazán po ověření nulových referencí. Cisternový Template 22 i návrat z 22 a knihovnický třetí Template i tři obsolete Itemy odstranili jejich autoři po ověření referencí. Čtyři společné důlní nástrojové merge integrované, ostatní větve zachované.

ROOT společná kontrola po dokončení celé grafické vlny: argc game:validate Mini exit 0 / 0 chyb / stejných 11 upozornění (8 konečných Itemů bez obnovy, 3 dřívější nepoužité resource); git diff --check Mini exit 0. Všech 18 start mapování zachovaných. Art-only dávky autorů zachovaly mechaniky a skončily reset/default/release. Žádný aktivní slot; nové obsahové zápisy znovu koordinovat, bez čekání na Images pod zámkem či předbíhání dodatečnou opravou.

| Dungeon | Ověřená datová verze | Grafika / otevřené body |
| --- | --- | --- |
| Observatory | 2 komnaty, 118 kroků z authored startu, normální i čočková zkratka, pending Cancel, jednorázové odměny a export/revisit | 6 finálních rekvizit a 2 přechody zapojené; nav smoke 43 success / 2 prohlédnuté screenshoty, všechny 4 manual/receiver cesty a přenesené identity ověřené; celý non-art fingerprint beze změn |
| Cistern | 2 komnaty, 191 kroků z authored startu; následný sedimentový proof ověřil 3 Clay, převoz a capacity rollback; nezávislé review bez P1/P2 | 9 finálních artworků zapojených, 13 vlastních assignments bez změn mechanik; 77 kroků a 9 prohlédnutých screenshotů bez publication errors |
| Mine | 2 komnaty, fokusový průchod 58 kroků, nástrojové identity, alternativní dláta, jednorázová pečeť a export/revisit | Nezávislé review včetně 4 sdílených merge bez P1/P2; 4 finální artworky zapojené v Mini a vizuální smoke ověřený |
| Shrine | 3 cesty a capacity rollback, prepared merges; nezávislé review bez P1/P2 | 6 finálních artworků zapojených v Mini, 14 vlastních Itemů/Line ikon, zachování mechanik ověřené; visual smoke 91 kroků a 10 prohlédnutých screenshotů bez publication errors |
| Library | 2 komnaty, 127 kroků včetně cleanup, zkratka, reserve identity, inkoust, pending Cancel, jediný nález a export/revisit; nezávislé review bez P1/P2 | 5 finálních artworků zapojených, 12 Itemů a 8 Line ikon; canonical mechaniky nezměněné, finálních 82 kroků a 9 prohlédnutých screenshotů bez publication errors |
| Castle | Hlavní průchod a export/revisit; doplňkových 35 kroků ověřilo autonomní krok, sfouknutí, dekovou zkratku/key1, pending Cancel a seal1 s vrácenou dekou | 6 finálních artworků zapojených a 7 screenshotů skutečně prohlédnutých; návrhy hubových následků nezapojené |

Probe setupy a přiznaný rozsah cheatování jsou v tematických poznámkách. Globální archeologický graf je popsaný níže; záchranná služba zatím není zapojená. Lokální dungeonové důkazy samy nepotvrzují dostupnost z hubu.

## Zapojený archeologický postup

Výchozí hub má pouze Colour Galleries. Jeho poslední fialový portál vydá vedle Architect Keystone také Gallery Survey (pz24h2xjelsaayvwauha3bsq). Svorník opraví Ancient Architect na Restoration I; od této fáze i ve všech pozdějších má ruční Build Archaeologist: 1 Planks + 1 Stone Block → Archaeologist za 3 s. Při existující stanici na stejném Boardu se stavba skryje a vypne.

Archaeologist iszn1fip4o7hp3555zedw80g má UI default, jednu frontu a šest krátkých ručních expedic. Nový Artwork hcrrrq8dh7gmtfcya6z35j00 je převzatý z velké Serakki skczlzhkp2pnyocisyvk2zac; celá stanice s mapou, lopatou a vykopávkami, 1254 × 1254, nativní alfa, byte-identické AVIF.

| Nález | Odkrývá |
| --- | --- |
| Gallery Survey | Ruined Observatory |
| Survey Star Fragment z Observatory | Overgrown Shrine |
| Shrine Root Inscription | Sunken Cistern |
| Cistern Survey Tablet | Abandoned Mine |
| Ancient Trilobite Seal | Forgotten Library |
| Surveyor’s Lost Plan | Haunted Castle |

Každá expedice používá přesně jeden nález v režimu reserve, za 3 s jej vrátí a vytvoří vstup poblíž stanice. Nález neexpiruje ani není zničitelný běžnými merge; uchovat jej jako fyzický důkaz odhalení a možnost rekonstruovat chybějící vstup. Nabídka se ukáže s nálezem na pracovním Boardu a skryje/vypne při existujícím vstupu; pro svatyni počítá i obě dokončené varianty. Během rezervace může řádek na chvíli zmizet, protože show dotaz hledá Board, ne Input. Žádný enable-when-exists na rezervovaný vstup: zablokoval by rozběh. Engine Cancel vrací přesnou identitu rezervovaného nálezu.

Kontrola existujícího vstupu je lokální na Boardu stanice, nikoli globální singleton. Přenesený nebo chybějící vstup lze rekonstruovat; nový vstup vede do stejných zachovaných Spaces, nikdy neresetuje puzzle ani nevrátí loot. To ještě není Market ani služba na obnovu zničených rekvizit uvnitř dungeonů.

Oprava architekta je svorník → kružítko → srdce → dostavba (2 Planks + 1 Stone Block). Observatory tak předchází Shrine. Popisy fáze I/II a obou součástek jmenují další krok; hráč může odměny držet a namontovat je až později, srdce nenahrazuje kružítko.

Kontrola dokončeného vzhledu vstupu má nyní interval 3 s, transformační job zůstává 0 ms. Používat tento klidný rytmus i pro budoucí dungeonové completion checky; nevyžadovat neviditelnou okamžitou změnu. Výběr mezi dvěma intervalovými větvemi může pulz vynechat, takže 3 s nejsou maximální latence. Entity a vlastní puzzle časování tento pokyn nemění.

Ověření nového postupu: tutorial → galerie zkratkou ve zdi → stavební suroviny z hubu → archeolog → skutečné puzzle observatoře → zkratka svatyně → tři opravy architekta. Jediné rané fixture je smetátko; nástroje, suroviny, svorník, mapa, kružítko a srdce jsou získané skutečnými interakcemi. Pozdější tři nálezy byly cheatované pro izolované ověření navazujících expedic; celé jejich puzzle se v tomto průchodu neopakovaly. Obnovy vstupů a Cancel jsou samostatné runtime důkazy. Validace: 0 chyb, 11 známých upozornění; chybějící-obnova původního Shrine vstupu zmizela díky archeologovi. Samostatné finální read-only review bez P1/P2. Celkem 325 zaznamenaných kroků: 322 úspěšných, 2 očekávaná guard odmítnutí, 1 přeskočený tick po guardu. Bez engine změn, commitu a pushe.

## Vzdálené dokončení svatyně

Svatyně používá Item outcome.space pro dokončovací stopu ve Space 1. Vstup už není zdarma ve výchozím hubu: odkrývá jej archeolog podle Survey Star Fragment z observatoře. Dokončené varianty dál vedou do původních zachovaných komnat.

Finální cradle merge přidá k dosavadnímu lokálnímu Heart + inscription jednu živou/ohnivou dokončovací stopu explicitně ve Space1. Skrytý intervalový Job vstupu ji spotřebuje spolu s jeho posledním Unit a vytvoří odpovídající dokončený vstup; obě varianty dál vedou hráče i předměty do původního Space40. Žádný Template reset, žádný přesun hráče při doručení. Plný hub odmítne finální MERGE atomicky; po uvolnění místa je nutné hráčské opakování merge, nikoli automatický readyJob retry. Živé oběti a syrový květ volí živý výsledek, ohnivá oběť ohnivý.

Pilot hotový: živý completion wt3snxfmsj8jzywo2iwu0hq2 → The Living Shrine mmo87xbzcpkn15vsxmpqapqi, ohnivý completion wrl85s7diyywo3ms84hhq90i → The Ember Shrine t9qj3bg2aky76vrg6lcg84nn. Původní vstup má Units1 / loose-kill / interval3000ms, dvě skryté0ms linky s exactmarkerinput a selfUnit1, bez Boardexists pravidla (po delivery doInput by se zablokovalo). Nový vstup vznikne na původní buňce vstupu, obě varianty dál navigují i přepravují do40. Výchozí hub má pouze vstup do galerie; všech18Spaces zůstává inicializovaných.

Obě nové fasády hotové v Big i Mini, nativní alfa a byte-identické soubory, geometrie původní stavby zachovaná: Blooming Mini cjtnxx7h4pzwyqur7f4xffua / Big xyt67s48mvpzw8ufxjmwp27a; Ember-Touched Mini v2shz2stxgfukdivuuem7mro / Big ohvq249gguxbe9ckqil45sj2. Vlastní2Item+2Line artwork assignments zachovaly mechaniky. Root i autor prohlédli skutečné fasády a Hub screenshoty.

Ověřené celé authored-start živá/ohnivá/zkratková cesta z tutorialu přes batoh/pilku/portál doHubu, bez entrance/materialcheat. Functionalproof546kroků zahrnuje očekávanýfullHubreject a hráčskýretry, zachované survivingHub+Shrineidentity, marker spotřebovaný jednou, samecell a revisit bez nového lootu. Graphicproof223success/2screenshoty/0publicationerrors. Cheatované pouze kapacitní fillery; normální autonomní dění v jiných světech se nezamrazuje. Proofy v tematické Notes d5f34963-2a22-4441-a95a-66c953f513e8 a visualizations/2026/10/06/01a111ff-9071-7a50-abc3-4619248d0857. Cleanup reset/default/release hotové. ROOT validace0chyb/12upozornění (původních11 + záměrnějednorázovývstup),diff-checkPASS. Další globální následky, semena, Market a pavučiny do pilotu nepřidané. Centrální CLI build aktuálního main dokončen, další souběžné buildy zakázané. Bez commitu/pushe.

## Registry chatů

| Chat | Thread ID (local) |
| --- | --- |
| Mini — Ruined Observatory | 01a111ff-8972-72b0-b0da-b9029fd3e066 |
| Mini — Sunken Cistern | 01a111ff-8b7e-74c1-95ac-8cba92930a9b |
| Mini — Abandoned Mine | 01a111ff-8dbd-7492-bb20-9fd1423a1d58 |
| Mini — Overgrown Shrine | 01a111ff-9071-7a50-abc3-4619248d0857 |
| Mini — Forgotten Library | 01a111ff-93a7-7673-bfc8-cc99abe54fc7 |
| Mini — Haunted Castle | 01a111ff-9775-7442-88f9-352e790e8f27 |
| Mini — Underworld | 01a1129f-8837-7220-a40b-aa3745c629c6 |

Šest původních dungeonů a sedmý skrytý Underworld mají samostatné chaty. Registry spravuje manažer; aktuální průběh patří do tematických MCP poznámek a hlášení. První obsahová vlna je commitnutá jako `5b28ef48d`; nová square/decor/Underworld vlna dosud není commitnutá.
