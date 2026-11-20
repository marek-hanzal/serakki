# Serakki Mini

## Notes

### Serakki Mini — dohody a rozcestník

Cíl asi 90 minut objevování/Apply/Receive, krátká výroba. Tutorial ruční, hub stavby/dungeony. Vtipy a ekonomické zkratky vítané; násilí může zničit odměnu a zanechat následky. Obnova zdrojů a cesta k finále ještě otevřené, další vrstvu navrhujeme společně.

**Poznámky jsou paměť rozhodnutí, ne druhé Studio.** Uchovávat koncept, důvod rozhodnutí, případně stručný návod řešení a otevřené otázky. Neopisovat Item chování, pravidla pohybu, linky, rozměry, souřadnice ani UID tabulky. Na detaily používat Item/resource links. Odbavené návrhy a historické logy odmazat; žádné souběžné MD přehledy.

| Téma | Note |
| --- | --- |
| Tutorial a ruční ekonomika | 2285e1f5-ed97-4b1a-973a-2f8c05e64d0e |
| Oheň, potraviny, úklid | 86d1afa3-7121-48ad-a355-12f17e517441 |
| Straka a následky | 11f4101d-4ffe-4411-8386-16d8c9701396 |
| Cestování | e821e243-07ec-41e3-a3e6-aea682613100 |
| Hub, galerie, architekt a duch | 0404a3b6-fbbe-4385-b6d9-d04684e05084 |
| Pigments | 4fc1d004-c170-479f-b708-022752a10f51 |
| Pigment Workshop | 53cdf305-351e-4b98-aad4-093a1f92ab6f |
| Scriptorium | dcc91dd8-00ad-40ba-9933-a0733c0d8b7c |
| Autoři/dungeon Notes a postup | 31e5932c-ece1-4f9d-b450-2c775bd03231 |
| Otevřené návrhy | 6fecfcc2-dcf8-4a15-be33-00f84f07a75b |

Pracujeme v Mini, média sdílíme přes Big. Potřebné artworky nyní generují, vizuálně kontrolují a importují přímo jednotliví autoři; vždy nejprve Big, potom stejné médium Mini, před kreslením hledat duplicity. Images necháváme spát a nové objednávky přes něj neserializujeme; rozpracované výstupy bezpečně předá příslušnému autorovi. Dlouhé generování nedrží writer lock. MCP nálezy k indexaci: local 01a10d62-fab3-7262-abfc-0e114eaa653e, opravám zadání dává člověk.

Authoring otevřeného projektu přes MCP, respektovat jediného writera a čerstvé revize/Note timestampy. Přesnou konfiguraci vlastní uložená hra. Při nové změně ověřit dotčenou věc, nepřebírat staré výsledky.

Světlo a stín tvoří atmosféru a čitelnost: výraznější oheň a lampy, slabší studená okna a voda, jemné barevné odrazy. Efekt může patřit i pasivnímu předmětu; místo stejného hala všude používat také vlastní masky pro projekce a malé kontaktní stíny. Finále držet hřejivé.

Artwork je společný toolset pro stavbu světa. Obecné předměty, dekorace a dlažba se pojmenovávají podle věci, materiálu, motivu a stavu, ne podle dungeonu, kde se právě používají. Specifický název patří skutečné questové, příběhové či mechanické identitě Itemu; jeho opakovaně použitelný artwork může mít obecný fyzický název. Před kreslením hledat vhodné existující assety. Shodné artworky v Mini a velké Serakki mají shodný název; přejmenování nemění UID ani nevytváří další kopie.

### Otevřené návrhy

- **Revizi názvů dungeonů necháváme až na finální polish hry.** Teď další přejmenování neřešit, aby nenarušovala rozpracovaný obsah a koordinaci autorů; již schválené názvy ponechat.
- Smysluplná obnova stromů/ložisek. Nesmí vyžadovat poslední surovinu, kterou hráč mohl spotřebovat. Přesná ekonomika není cíl; objevené zkratky vítané.
- Další účel oprav architekta a blueprintů domluvit společně. Budovy pomáhají, vybrané ruční alternativy zůstávají; žádný tvrdý townhall gating.
- Market/náhradní zásoby po destruktivním řešení: zničená věc + poplatek, dostupnost podle odkrytého dungeonu. Přenesení není zničení; nesmí vytvořit nekonečný loot.
- Rozhodnutí dungeonů mohou měnit výrobu či obnovu na hubu, např. corrupted porost. Následky fyzicky interpretovat, vedlejší produkty využít nebo nabídnout rozumný úklid.
- Ledové puzzle potřebuje obnovitelný zdroj. Roztomilý hloupý pavouk a pavučiny mohou dělat bordel; louč je spálí. Zatím nápady.
- Svět méně sterilní, různorodé půdorysy a tematická výzdoba. Dekorace mohou zůstat bez funkce a mají být přenositelné; návrhy konkrétních dungeonů u autorů.
- Očista Corruption, špinavého smetátka a využití kostí/zuhelnatělého masa zatím k dohodě. Připravené fantasy switche mohou později podpořit logické puzzle; neimplementovat jen proto, že existuje artwork.

#### Finální lávka

Schválená široká kamenná lávka s nesouměrnými křídly propojuje návraty do dungeonů s hřejivým společným závěrem. Po hradu si archeolog půjčí rodinnou pečeť, vrátí ji a založí lávku spolu s dopisem, který vede hlavní stavební cestou. Menší žerty a vedlejší interakce si hráč objevuje sám.

Založení odhalí přehlédnutá důlní ložiska i nové příběhové lístky. Mosazný klínek lze najít už při prvním průchodu knihovnou jako zdánlivě nepotřebnou podložku; později dostane smysl ve stavbě lávky. Mramor a zlato patří stranou do odlišných místností; ruční těžba má konečnou zásobu s rezervou nad cenu lávky. Při návratech se uplatní také krusta z použitého kotlíku a slída z hlušiny. Slévárnu lze postavit u architekta. Nic z toho nerestartuje původní puzzle ani nálezy.

Stavba spotřebuje skutečné suroviny, ne tokeny. Stavba má tři výrazné vizuální stavy a dva krátké stavební kroky. Tempo závěru už směřuje ke společnému ohni; nálezy z dungeonů připomínají cestu a opakovaná výroba ji zbytečně neprodlužuje. Sedm hlavních tokenů patří až do hotových slotů; zahradní a důlní varianta zanechá odpovídající upomínku u závěrečného ohně. Podsvětí zůstává volitelné. Hotovou lávku zapálí sklenice hvězdného prachu, prázdná sklenice se vrátí. Hvězda pro výrobu prachu se spotřebuje: hledání další existující hvězdy je záměrná výzva, nikoli obnovitelný zdroj.

Hlavní cesta je zapojená až ke společné mýtině a umožňuje návrat na nádvoří. Menší závěrečný úkol a finální polish ještě domluvíme.

_Linked: Tree, Stone Outcrop, Stone Excalixe, Stone Block, Charred Game Meat, Animal Bones, Dirty Feather Duster, Corruption, Bucket With Ice, Tess's Colour Galleries, Homeward Bridge — Foundation, Homeward Bridge — A Way Home._

### Portály a cestování — dohoda

Otevření portálu je akce ve světě, nikoli okamžitý transport hráče. Hráč sám rozhodne, kdy projde. Zátaras lze řešit postupně, rychle hrubou silou, šetrně pilou nebo ohněm; rozdíly zanechají materiál či bordel.

Tutorial zůstává dostupný i po odchodu do hubu. Cestování zachovává stav místností a zásoby, nevytváří novou sadu vybavení. Batoh je prostředek, jak si věci brát s sebou; jeho okno dovolí poslat náklad zpět.

Předměty lze posílat samostatně portálem, entity mohou cestu použít samy. Proto jsou dungeonové návraty navázané na skutečnou předchozí komnatu, ne hráčovu historii „previous“; ta má smysl pro Inventory okno.

Jantarová rodina portálu má být totožná v Big i Mini. Oválné portály pro svět, galerijní a tematické průchody pro vnitřní příběh. Artwork a přesné destinace najdeš ve Studiu.

_Linked: Boarded Portal, Partly Unboarded Portal, Burning Portal, Open Portal, Axe, Pickaxe, Lit Torch, Burnt-Out Torch, Clutter, Loose Ash, Hand Saw, Stone Chisel, Return Portal, Planks, Fire._

### Tutorial a ruční ekonomika

Tutorial učí objevování Apply/Receive a fyzické důsledky, ne automatizaci. Hráč začíná s vybaveným Inventory batůžkem; starter s Unpack jsme odstranili, protože dvě různé podoby batohu mátly. Úvodní dopis má vysvětlit, že hráč je tu „bůh“: přesouvá věci, zkouší kombinace a může vozit i stromy či dungeonové vstupy.

Základní cesta: vytáhnout nástroje, zkusit dřevo/kámen a ruční opracování, získat jablko pro straku a klíč k truhlám, otevřít portál. Není nutné udělat vše ani najít jediné správné řešení. Pila je jemnější alternativa ke hrubé síle; klíč dovolí zachránit obsah obou truhliček.

Zásoby jsou konečné, ale přesná ekonomika není cíl. Kombinace postupné těžby a pokácení pilou nebo vtip se sekerou zaseknutou ve skále jsou schválené odměny za objev. Excalixe obnovuje existující ložisko; běžná obnova zaniklých zdrojů zatím není.

Tyčky a látka jsou celé předměty; Units jsme zrušili, protože vracení použitých tyček dělalo zmatek.

Border je přenositelná přírodní výzdoba. Obyčejné skály používají již existující artwork, ale neslibují skrytou truhlu. Rozmístění a přesné recepty patří Studiu.

_Linked: Axe, Hand Saw, Pickaxe, Stone Chisel, Tree, Stone Outcrop, Wood, Planks, Wooden Stick, Cotton Fabric, Stone, Stone Block, Stone Excalixe, Apple, Locked Chest, Empty Open Chest, Chest Key, Flint And Steel, Stone-Encased Chest, Partly Exposed Chest, A Note For The Road, The Magnificent Magpie, Folded Parchment._

### Oheň, potraviny a úklid — rozhodnutí

Oheň má podporovat zkoušení: hráč si složí louč a ohniště, může opékat, spalovat i hasit překvapivými věcmi. Fire je sekundární artwork overlay; nevytvářet samostatný přenositelný „ohen Item“.

Předměty a zbytky mají fyzický význam. Jídlo se kazí i na tyčce, takže nasazení není konzervant. Použitelná tyčka se vrací, ohořelá už ne. Maso hozené přímo do plamenů zuhelnatí; nevydává se hotový pokrm bez přípravy.

Malý papír nebo látka nespotřebuje celou hořící louč; závažnější podpálení ji může nechat dohořet. Peří může shořet beze zbytku, těžší odpad zanechá popel. Přesné kombinace a časy vlastní Studio.

Smetátko pomáhá udržovat Board, ale není univerzální mazátko: lehký bordel uklidí, pokus o těžkou špínu ho zašpiní a Corruption nepřemůže. Očištění špinavého smetátka zatím není navržené.

Ohniště má být živá rekvizita s palivem a zbytky. Straky a násilí mají vlastní konceptovou poznámku; samovolné šíření požáru jsme nezavedli.

Hvězdný prach ve sklenici je záměrně magická, čistá alternativa běžného zapalování a paliva. Působí pouze na místa určená k ohni; neslouží k podpálení libovolných předmětů nebo bytostí. Při rozhoření uklidí starý popel bez rozházení dalších zbytků. Magické zapalování spotřebovává zásobu prachu; sklenice se vrací prázdná.

_Linked: Wooden Stick, Cotton Fabric, Unlit Torch, Lit Torch, Burnt-Out Torch, Flint And Steel, Tree, Burning Tree, Firewood, Stone, Campfire, Campfire Burning, Campfire Extinguished, Loose Ash, Apple, Spoiled Apple, Apple On Stick, Roasted Apple On Stick, Raw Game Meat, Spoiled Raw Game Meat, Charred Game Meat, Bio-Waste, Dirty Feather Duster, Feather, A Note For The Road, Burning Note For The Road, Burning Cotton Fabric, Feather Duster, Clutter, Corruption, A Way Through, Loose Stardust, Jar of Stardust, Fire, Folded Parchment._

### Straka — hravé volby a následky

Straka je živý tutorialový protějšek: krade klíč, nechá se nakrmit nebo zabavit sochou. Klíč může znovu získat, takže odměna není definitivně „vyřízená“. Peří má být dostupné mírumilovně — hráč si o ně může říct nebo straku nakrmit, ne čekat na vzácný drop či být tlačený do zabíjení.

Volitelné gagy: straka v bedýnce, na tyčce, uhýbání kameni a opečená straka vyléčitelná jablkem. Uvěznění má být dočasné a fyzické rekvizity nezmizí bez důvodu. Socha zůstává; neláká hráče k dalšímu násilí a nevyrábí nové klíče.

Hrubé násilí ničí nesený klíč. Zvlášť pila a pokus upálit straku dávají Corruption jako odpověď na čin; léčení straky ji nesmaže. Přímé spálení a groteskní „opečení na tyčce“ jsou záměrně jiné výsledky. Straka může do některých situací vstoupit sama; nechráníme ji před každým hráčovým nepořádkem.

Není to systém dobrého/špatného konce: zkusil jsi něco, svět fyzicky odpověděl. Konkrétní stavy, dropy a pohyb jsou ve Studiu. Očista Corruption a další využití kostí zatím otevřené. Duch se strakou je skrytá odbočka do Underworld, jehož poznámka vlastní tento quest.

Úvodní klíčová straka je jedna konkrétní postava napříč všemi živými proměnami. Její smrt včetně spojení s duchem má trvalý následek: u závěrečného ohně její místo drží náhrobek. Finále ji nevzkřísí; přesunutí rekvizit ani úklid Corruption výsledek nevrátí.

_Linked: Magpie, Magpie With Key, Well-Fed Magpie, Apple, Apple On Stick, Roasted Apple On Stick, Spoiled Apple, Chest Key, Feather, Bio-Waste, Wooden Stick, Magpie On Stick, Roasted Magpie On Stick, Roasted Magpie, Stone, Magpie Matrix Dodge, Roasted Magpie Holding Stone, Axe, Pickaxe, Hand Saw, Raw Game Meat, Clutter, Corruption, Campfire Burning, Burning Magpie, Burning Well-Fed Magpie, Animal Bones, Loose Ash, The Magnificent Magpie, Open Portal, Return Portal, Empty Wooden Crate, Magpie In Wooden Crate, Magpie Memorial, Reconciled Magpie, Fire, Magpie Memorial._

### Hub, galerie a architekt — koncept

Hub propojuje výpravy s postupnou opravou Ancient Architect. Dílky z různých dungeonů dávají smysluplnější odměnu než „townhall 1“. Archeolog otevírá další expedice podle nálezů, jeho společná posloupnost a autoři jsou v koordinační poznámce.

Od první opravy architekta získáš archeologa i plán Scriptorium. Plán dílny už není kreslicí stůl jako loot galerie; galerie dává vlastní token vyřešené záhady a dílek architekta. Pila z nabídky odstraněná, dokud nedostane zajímavý gameplay účel.

#### Učení v galerii
1. Připravená červená koule: jemně opravit stojan, spojit a aktivovat průchod. Jednoduché seznámení.
2. Obě bezbarvé koule obarvit štětcem ze dvou sudů, mezi barvami jej umýt, smíchat modrou a žlutou na zelenou. Plátno jen výzdoba.
3. Vyrobit si barvu z pigmentů, vody a připraveného paliva; získat fialovou a dokončit galerii. Samostatná workshop poznámka drží stručný návod.

Puzzle rekvizity dávat do pracovního středu, dekorace na okraje, aby hráč nemusel testovat každou ozdobu. Půdorys naznačovat přenositelnou dlažbou; modulární zdi byly zamítnuté kvůli vzhledu. Galerie má vlastní dekorace, bez lidských obličejů: krajiny či karikatury/potvory ano. Svět má vypadat plnější, ne repetetivně z jednoho assetu.

Duch krade koule a hráč jej může přimět je vrátit. Je překážka a příležitost ke zkratce, ne nevratná ztráta řešení. Zkratka zdí mezi první a poslední komnatou nejprve pustí jen předměty/ducha, po rozšíření i hráče. Všechno se dál dá nosit.

Rozebírání osazených stojanů pomáhá při omylu. Rozbití aktivního rámu ztratí aktivaci; oprava vrátí vypnutý, potřebuje nový zdroj aktivace. Úplné zničení má následky, univerzální Market zatím není. Nová aktivace finále může znovu vydat odměny; globální zákaz není implementovaný.

Konkrétní umístění, chování Items, linky a artworky vlastní Studio, ne tato poznámka.

_Linked: Ancient Architect Ruins, Ancient Architect Restoration I, Ancient Architect Restoration II, Ancient Architect Restoration III, Ancient Architect Restored, Architect Keystone, Ancient Drawing Compass, Architect Crystal Heart, Tess's Colour Galleries, Return To The Courtyard, Broken Orb Pedestal, Broken Orb Pedestal, Broken Orb Pedestal, Broken Orb Pedestal, Broken Orb Pedestal, Blue Pedestal, Yellow Pedestal, Awakened Blue Pedestal, Awakened Yellow Pedestal, Stone Chisel, Dormant Gallery Portal, Active Gallery Portal, Active Gallery Portal, Dormant Gallery Portal, Active Gallery Portal, Dormant Gallery Portal, Broken Gallery Portal, Broken Gallery Portal, Broken Gallery Portal, Pickaxe, Stone, Ghost, Cracked Gallery Wall, Small Hole In The Wall, Breach In The Wall, Cracked Gallery Wall, Small Hole In The Wall, Breach In The Wall, Ghost With Red Orb, Red Orb, Lit Torch, Return To The Previous Chamber, Return To The Previous Chamber, Chromatic Scriptorium, Awakened Red Pedestal, Red Pedestal, Blue Orb, Yellow Orb, Awakened Green Pedestal, Green Pedestal, Green Orb, Awakened Purple Pedestal, Purple Pedestal, Purple Orb, Archaeologist, Gallery Insight Token, Paint Barrels, Painter's Easel, Colourful Mosaic Fragments, Blue Painter's Brush, Yellow Paint Barrel, Paintling Portrait, Mosaic Stone Bench, Abstract Colour Sculpture, Rolled Paintings Rack, Colorless Orb, Red Paint Barrel, Empty Used Paint Barrel, Blue Paint Barrel, Yellow Painter's Brush, Clean Painter's Brush, Chromatic Scriptorium Blueprint, Dirty Painter's Brush, Painter's Rinsing Bucket, Stone Paving With Coloured Inlays, Regular Inlaid Flagstones, Irregular Inlaid Flagstones, Floral Mosaic Paving, Ghost With Green Orb, Ghost With Blue Orb, Ghost With Yellow Orb, Cyan Orb, Ghost With Cyan Orb, Ghost With Purple Orb, Ghost With Colorless Orb, Gallery Wall With Large Breach, Ghost, Red Orb, Chunky Portal Return, Archaeologist, Paint Barrels, Stone Paving With Coloured Inlays, Regular Inlaid Flagstones, Irregular Inlaid Flagstones, Floral Mosaic Paving, Green Orb, Blue Orb, Yellow Orb, Color Puzzle Cyan Orb, Purple Orb._

### Scriptorium a odměna galerie

Galerie má dát vlastní token „rozluštil jsi záhadu“ a součástku k architektovi. Token zachoval původní identitu průzkumného nálezu, aby zůstala archeologova návaznost.

Scriptorium plán získáš až z opraveného architekta vedle archeologa. Blueprint je pergamen s overlayem dílny; při stavbě se spotřebuje, nedělá další dekorativní použitý stůl. Nabídka má chránit před bezúčelnými duplicitami a zůstává i po další opravě architekta.

Tři staré kreslicí stoly s obrázky odstraněné z obou her. Sawmill nabídka odložená, dokud pro ni není rozumná herní role.

_Linked: Chromatic Scriptorium Blueprint, Chromatic Scriptorium, Ancient Architect Restoration I, Gallery Insight Token, Chromatic Scriptorium, Colours By The Fire._

### Koordinace Mini a postup dungeonů

Root vlastní tutorial, hub, galerii a společnou vrstvu architekta/archeologa. Autoři vlastní tematické puzzle a své Notes:
| Dungeon | Chat (local) | Note |
| --- | --- | --- |
| Observatory | 01a111ff-8972-72b0-b0da-b9029fd3e066 | a6ccf769-0803-4f05-96e2-7ba40b96455d |
| Cistern | 01a111ff-8b7e-74c1-95ac-8cba92930a9b | 010d6773-1a1a-4999-916f-51c32aecec6e |
| Mine | 01a111ff-8dbd-7492-bb20-9fd1423a1d58 | 2eda8f8d-60f7-4931-be9d-4110817692c1 |
| Shrine | 01a111ff-9071-7a50-abc3-4619248d0857 | d5f34963-2a22-4441-a95a-66c953f513e8 |
| Library | 01a111ff-93a7-7673-bfc8-cc99abe54fc7 | 581bf362-4e59-468d-8851-7da05fa8052e |
| Castle | 01a111ff-9775-7442-88f9-352e790e8f27 | 8d2aade6-d3c4-4ae8-afc8-be0db4df73eb |
| Underworld | 01a1129f-8837-7220-a40b-aa3745c629c6 | ce631253-ed8b-4fe9-b908-ab416692f595 |

Galerie je vstupní lekce. Její nález otevře Observatory, potom Shrine, Cistern, Mine, Library a Castle. Stopy jsou vratné, aby přenesený nebo ztracený vstup šel znovu odkrýt bez resetu puzzle/lootu. Tím se ještě neřeší ztracená vnitřní rekvizita; Market je otevřený.

Architekt skládá odměny z Galerie, Observatory a Shrine. Archeolog představuje výpravy, Scriptorium návaznost barevné magie do hubu. Underworld je skrytá volitelná odbočka přes ducha a straku, mimo posloupnost archeologa.

Bez kvóty tří místností, času nebo čtvercových map. Chceme různé cesty, fyzické následky a recovery; širší kompozice a globální dopady ještě k dohodě. Autoři mají průběžně sladit sdílené zásahy, ne nezávisle měnit společné Items. Note-only úklid vlastních Notes může běžet paralelně; staré granty a fronty nejsou současný backlog.

_Linked: The Overgrown Shrine, The Living Shrine, The Ember Shrine, Shrine Living Completion, Shrine Fire Completion, Archaeologist, Gallery Insight Token, Inventory, Inventory Door, Cuckoo Nest, Clay Vase With Flowers, Empty Wooden Crate, Mossy Root Bench, Boarded Portal, Partly Unboarded Portal, Open Portal, Return Portal, Burning Portal, Back To Perfectly Ordinary Problems, Axe, Hand Saw, Pickaxe, A Note For The Road, Paint Barrels, Painter's Easel, Colourful Mosaic Fragments, Tree, Rocks, Stone Outcrop, Forest, Clay Deposit, Sand Deposit, Blooming Overgrown Shrine, Ember Touched Overgrown Shrine, Archaeologist, Starter Backpack Empty Open, Paint Barrels._

### Haunted Castle

#### Koncept a průchod

Hrad staví na laskavém kontrastu: vrátný potřebuje světlo a klid, stydlivý rodinný duch deku, postýlku a nerušenou tmu. Humor vychází z jejich potřeb, nikoli z boje nebo trestu.

Vstup odhalí archeolog pomocí ztraceného deníku z Library. U vrátného si pomoz rozsvícenou lampičkou a požádej o klíč, nebo ho přikryj dekou. Truhla v síni vydá dvě deky a zůstane prázdná. Odemkni schodiště a druhou deku vezmi nahoru. Rodinného ducha nejprve zabal do deky a potom ho přesuň do postýlky. Dokud v komnatě svítí lampička, je vzhůru; ve tmě usne. Nerušený spánek přinese rodinnou pečeť, kterou můžeš odnést domů.

Pírkem lze opakovaně polechtat spícího chrliče. Na dvanáct sekund se vzbudí a zamračí; vrátný se přímo na svém políčku rozesměje a ukazuje na něj, obě zbroje v síni se také rozesmějí. Po usnutí chrliče smích ustane. Vrátný si přitom pamatuje, zda ještě drží klíč, skončil směnu, nebo už dostal deku; žert neobnovuje odměny. Klíč lze během smíchu získat oběma původními cestami.

Křesadlo zapálí svícen za jeden ze svých osmi úderů. Svíčky hoří minutu, potom zůstanou vyhořelé voskové pahýly; bez nového vosku je nelze znovu zapálit. Jde o volitelné světlo a drobný důsledek hráčova pokusu. Podmínky obou duchů vyhodnocují rodovou lampičku.

Dvě zbroje postavené vedle sebe se přitáhnou a na tři sekundy spojí v high-five póze. Potom se vrátí jako dva samostatní rytíři na náhodná volná místa. Jejich smích odpovídá právě bdícímu chrliči.

Kytici lze kliknutím vyndat z vázy a přetažením ji zase vrátit. Kytice předaná běžnému či smějícímu se rytíři nahradí jeho meč. Vedle rytíře bez kytky spustí třísekundovou scénu s klečící nabídkou; dvojice se pak náhodně rozejde, jednomu kytice zůstane a po krátké náhodné chvíli ji odhodí zvadlou. Dva rytíři s kyticemi místo nabídky tři sekundy šermují. Oba odhodí zvadlé kytice a mohou zůstat vedle sebe, takže následuje high-five. Použitý je první obrázek květinového souboje.

Při zaplněné místnosti všechny rozklady čekají na místo pro celý výstup. Konzumovatelní rytíři nemají Lifetime, který by je mohl zničit během přitahování. Statická validace obecně dovoluje recepty mezi různými kusy stejné definice i vzájemné recepty; skutečné cyklické vlastnictví runtime instancí zůstává zakázané.

#### Rozhodnutí a jejich důvody

Široká rodová síň a útulnější dětská komnata mají odlišnou náladu. Rekvizity tvoří drobná příběhová zákoutí kolem volného prostoru pro zkoušení; nesvítící svícen nesoutěží s hradní lampičkou o význam světla v puzzle.

Obě řešení vrátného mají stejnou hodnotu pro postup. Skončená směna a zasloužený spánek jsou různé podoby pomoci, žádný lepší či horší konec.

Každá použitá deka zůstane u přikrytého ducha a z desky se spotřebuje. Truhla v síni vydá jedním kliknutím přesně dvě deky a promění se v prázdnou; v dětské komnatě je od začátku prázdná truhla. Na desce nezačíná žádná volná deka. Rozpočet dvou kusů pokrývá vrátného i rodinného ducha, takže laskavá zkratka neblokuje postup. Odemčení není demolice: dveře zůstávají na pantech, proto není důvod přidávat dřevěný odpad.

Návraty mají uchovat důsledky hráčových zásahů, ne sloužit k opakovanému získávání nálezů. Pokud pozdější obecná mechanika umožní ztratit povinné pomůcky, recovery má obnovit možnost postupu bez farmení unikátní pečeti; takový systém zatím není navržený.

#### Otevřené, dosud nezapojené

- Vrátný po směně by mohl dobrovolně pomáhat u pily; spícího by šlo probudit. Následek volby má být později změnitelný, bez dalších odměn.
- Volitelná demontáž otevřené zábrany by mohla nabídnout materiál k opětovnému využití. Současné puzzle ji nepotřebuje.

##### Rytíř a světlo

Výchozí lampička v hale je zhasnutá. Rozsvícená lampička v dosahu close (včetně diagonály) přiměje rytíře zakrýt si oči; po zhasnutí nebo odsunutí světla se vrátí do běžné podoby, případně se směje, pokud je gargoyle vzhůru. Zakrytý rytíř dál přijímá kytku a může se účastnit high-five i nabídky květin.

Rytíř s vlastní i darovanou kytkou reaguje na blízké světlo hned vlastním pulzem přímo na svém políčku: pustí použitelnou čerstvou kytici a zakryje si oči. Darovaná kytka bez světla vadne po krátké náhodné chvíli. High-five, nabídka i květinový souboj používají Interval 3000 ms a jednu Unit; žádná společná póza nemá Lifetime ani průběhový progress bar. Na plné desce se obě položky vydají společně až po uvolnění místa, žádná se neztratí.

##### Duch jako květinový poslíček

Nezabalený vrátný před i po předání klíče při svém plavání sbírá čerstvou kytku ze země nebo z plné malované vázy; váza po sebrání zůstane prázdná. Zvadlé kytky ignoruje. S kyticí hopsá každou sekundu a při srážce s běžným, smějícím se nebo před světlem zakrytým rytířem mu kytici dá. Rytíř odloží meč a duch pokračuje bez kytky. Platí i pro smějící se podoby ducha; změna smíchu kytici neodhodí.

Opakovaně použitelné pírko na nesoucího ducha pustí jednu čerstvou kytku a na dvě sekundy ho přepne do naštvané pózy s rukama nahoře. Potom se vrátí k plavání a může kytku znovu sebrat. Naštvaná póza používá Interval a jednu Unit, bez progress baru. Deka se při přikrytí spotřebuje, pustí nesenou kytku a uloží ducha ke spánku. Žádná z těchto proměn neobnoví již vydaný klíč; klíč lze požádat i během nesení nebo rozčilení. Plná deska odmítne celý pokus o upuštění, dokud není místo pro všechny výstupy.

##### Pírko na ducha i rytíře

Pírko funguje také na prázdného vrátného, jeho smějící se a zabalené podoby i rodinného ducha před a po přikrytí. Na dvě sekundy se rozčílí a potom se vrátí do odpovídající fáze; žert nevrací již vydaný klíč ani pečeť. Polechtaný stydlivý duch dál nesmí překročit žádný ze svých tří zakázaných prahů.

Jednotlivý rytíř se po polechtání komicky ohradí, chrání si žebra a upustí dlouhý meč v kresbě. Reakce se liší od ducha s oběma rukama nahoře. Rytíř s vlastní nebo darovanou kytkou pustí jednu čerstvou použitelnou kytici. Po dvou sekundách se vrací podle aktuálního světla a bdícího chrliče. Reakce používají Interval 2000 ms a jednu Unit, bez progress baru. Pírko zůstává použitelné; plná deska odmítne upuštění kytky celé, dokud není volné místo.

Darovaná kytka vadne pomocí váženého losu 1:29 každých 100 ms. Záměrný nečinný los má nedostupný Materials input na vlastní definici v dosahu self: owner se nikdy nevybírá jako materiál a na jeho políčku jiný Board root nestojí. Tento los tedy spotřebuje pulz před přijetím Jobu; prázdný běžící Job nesmí blokovat pírko, světlo ani párování.

Reakci na bdícího chrliče vlastní sám duch: krátká podmíněná proměna proběhne na jeho původním políčku, stejně jako návrat po usnutí. Chrlič nemá žádné přitahovací řádky ani cílové Units vstupy. Samostatné čtyřsekundové plavání vrátného zůstává zachované; nosící podoby se už přepínají samy i s kytkou.

##### Dvě deky bez kopírování

Rodinný duch se před přikrytím zobrazuje bez deky. Přikrytí spotřebuje jeden kus; zklidněný duch už má deku v kresbě a může do postýlky. Stejné vlastnictví zachovávají polechtané podoby. Pečeť vydá až spánek v postýlce, nikoli přikrytí. Přikrytí vrátného po vydání klíče už žádný další klíč nedává. Truhla čeká na místo pro celý výstup; nevydává části ani další zásobu při návratu. Plná i prázdná truhla používají shodně opravené víko odpovídající celému půdorysu.

##### Duch uvnitř zbroje

Volně plující vrátný bez kytice může vlézt do rytíře a předvést s ním komické „booo“: přikrčená póza, ruce nahoře s kmitajícími prsty a jedna zvednutá noha. Zvednuté hledí odhaluje našeho ducha. Bdícímu chrliči se i uvnitř zbroje gebí a ukazuje na něj prstem; po usnutí se vrátí k póze „booo“. Po žertu duch vyplave ven a rytíř naváže na okolní světlo a smích. Vrátný si pamatuje předání klíče a uvnitř zbroje nejde propašovat přes jeho zakázané prahy. Duch s kyticí dál předává květiny.

Rytíř s vlastní i darovanou kyticí se směje bdícímu chrliči a kytku přitom drží. Po usnutí se uklidní; předávání, květinový souboj, vadnutí, světlo i pírko dál zachovávají své dosavadní důsledky.

##### Zabydlená dětská komnata

Čtecí kout, medvídek, závěsná kometa, květiny a rodinný portrét dávají postýlce vlastní zázemí. Duch po uložení zůstává v postýlce: světlo ho budí, tma uspává. Spící kresba má mírně potemnělý noční tón. Probuzení přeruší čekání na pečeť; další usnutí začne od začátku. Po vydání pečeti mohou světlo i tma dál měnit jeho podobu, ale další odměna už nepřibude. Pečeť dál patří do domácího mostu.

_Linked: Haunted Castle, Nightlight — Unlit, Nightlight — Lit, Restless Castle Porter, Off-Duty Castle Porter, Tucked-In Castle Porter, Moonstitched Blanket, Royal Nursery Key, Locked Nursery Stair, Royal Nursery Stair, Castle Gate To Homeland, Stair Down To Vestibule, Servants' Stair To Homeland, Shy Royal Spirit, Comforted Royal Spirit, Spectral Family Seal, Sleepy Ancestor Portrait, Empty Royal Rocking Cradle, Regular Limestone Paving, Irregular Flagstone Paving, Crowned Keys Paving, Candelabrum — Unlit, Velvet-Curtained Window, Linen Coffer, Crossed-Key Banner, Dozing Gargoyle, Feather, Gilded Suit Of Armour, Grumpy Gargoyle, Flint And Steel, Candelabrum — Lit, Candelabrum — Burned Out, Clay Vase With Flowers, Clay Vase, Flowers, Spoiled Flowers, Suit Of Armour With Flowers, Suit Of Armour With A Gifted Bouquet, A Courtly Flower Offering, Suits Of Armour Fencing With Flowers, High-Fiving Suits Of Armour, Castle Porter With Flowers, Off-Duty Castle Porter With Flowers, Indignant Castle Porter, Indignant Off-Duty Castle Porter, Tickled Suit Of Armour, Indignant Tucked-In Castle Porter, Indignant Royal Spirit, Indignant Comforted Royal Spirit, Linen Coffer, Ghost-Possessed Suit Of Armour, Off-Duty Ghost-Possessed Suit Of Armour, Royal Spirit Awake In Cradle, Royal Spirit Sleeping In Cradle, Rested Royal Spirit In Cradle, Teddy Bear, Low Bookshelf, Green Reading Armchair, Comet Mobile, Haunted Castle, Nightlight, Moonstitched Blanket, Arched Stair Door — Open, Regular Limestone Paving, Irregular Flagstone Paving, Crowned Keys Paving, Velvet-Curtained Window, Grumpy Gargoyle, Laughing Ghost, Laughing Suit Of Armour, Candelabrum — Burned Out, Suit Of Armour With Flowers, Suit Of Armour Offering Flowers, Suits Of Armour Fencing With Flowers, High Fiving Suits Of Armour, Suit Of Armour Shielding Its Eyes, Ghost With Flowers, Laughing Ghost With Flowers, Indignant Ghost, Tickled Suit Of Armour, Ghost Possessed Suit Of Armour, Laughing Suit Of Armour With Flowers, Laughing Ghost Possessed Suit Of Armour, Royal Ghost Awake In Cradle, Royal Ghost Sleeping In Cradle._

### Sunken Cistern — zatopená cisterna

Dvě komnaty propojuje práce s vodou: uvolnit suché, zvednout uzavřené a odhalit pohřbené. Vratné vědro podporuje experimentování; odnesitelný sediment dává čištění hmotný následek. Vodárenská dílna a zarostlá klidnější nádrž mají odlišné rekvizity a charakter.

#### Rozhodnutí

- Voda dózu pouze vyplaví. Průhledné sklo ukazuje uloženou bronzovou rukojeť; její získání vysvětluje ruční vyzvednutí a otevření dózy. Samostatný Dirty Glass Jar využívá společný předmět a jeho existující čištění.
- Naplněná jímka po vyzvednutí dózy nemá sklenici. Nabírání a vracení vody je drobná vratná interakce bez dalších odměn.
- Cistern Insight Token potvrzuje vyřešení cisterny. Odkrytí Abandoned Mine dál potřebuje čistou tabulku i token; tabulka se odevzdá do průzkumu, token zůstává. Globální progression a recovery vlastní Root.

_Linked: The Courtyard Cistern, Reservoir Stair, Upper Sluice Stair, Shallow Puddle, Cistern Bucket, Cistern Water Bucket, Silt-Choked Sluice, Softened Silt Sluice, Cleared Sluice, Sunken Stoppered Jar, Floating Stoppered Jar, Recovered Jar Sump, Cistern Valve Handle, Seized Lower Sluice, Drained Archive Basin, Silt-Coated Survey Tablet, Cistern Survey Tablet, Reservoir Keeper's Sign, Old Maintenance Stair, Clay, Mossy Copper Pipe, Reservoir Keeper's Bench, Damp Block Paving, Worn Flagstones, Overflow Groove Paving, Mossy Drain Grate, Copper-Framed Water Level Gauge, Copper Valve Manifold, Fern-Crowned Column, Sediment Barrow, Green Glass Sconce, Blooming Garden Token, Scorched Garden Token, Hand Water Pump, Closed Supply Valve, Open Supply Valve, Dirty Glass Jar, Emptied Jar Sump, Cistern Insight Token, Sunken Cistern, Water Puddle, Clay, Silt-Choked Sluice, Softened Silt Sluice, Cleared Sluice, Bronze Valve Handle, Silt-Coated Survey Tablet, Clean Survey Tablet, Stone Maintenance Stair, Mossy Copper Pipe, Copper-Edged Stone Bench, Damp Block Paving, Worn Flagstones, Overflow Groove Paving, Mossy Drain Grate, Copper-Framed Water Level Gauge, Copper Valve Manifold, Fern-Crowned Column, Sediment Barrow, Green Glass Sconce, Hand Water Pump, Closed Water Valve, Open Water Valve, Sunken Glass Jar Sump, Floating Glass Jar Sump, Filled Stone Sump, Seized Lower Sluice, Drained Sluice Basin, Empty Stone Sump, Waterworks Insight Token, Brass Shim, Copper-Framed Slate._

### Serakki Mini — Ruined Observatory

Optická hádanka o obráceném obrazu. Odměnou je astronomův kompas a token objevu pro další průzkum.

#### Krátký návod

Osadit teleskop nalezenou čočkou a pozorovat oblohu. S obrácenou mapou a vrácenou čočkou pokračovat odhalenými schody do archivu. Mapu opravit pomocí zrcadla osazeného čočkou. Správně orientovanou mapu uložit do nebeského kabinetu; token předat archeologovi pro odhalení svatyně.

#### Koncept a důvody rozhodnutí

- Průzkum má zanechat trvalý objev, nikoli obnovitelnou zásobárnu odměn. Obnova přístupu proto nesmí znamenat vymazání hráčova pokroku.
- Čočka představuje užitečný nástroj; její význam nemá skončit jedním správným úkonem.
- Mapa zůstává uložená v archivu; pokračování stojí na tokenu objevu, ne na další kopii mapy. Vtip na rubu obrácené mapy: astronomův seznam tří koláčů a jedné lžíce.
- Širší dílna a kompaktní archiv mají vlastní astronomickou dlažbu a různorodé kouty; volný střed patří práci s optikou. Přenositelné rekvizity dotvářejí místo, aniž by každá musela být dalším strojem.
- Hvězdný prach dává důvod vracet se i po vyřešení hádanky. Lapač spotřebuje nalezenou hvězdu; hledání další z existujících hvězd je záměrná výzva. Sklenice zůstává vratným obalem. Odměna za průzkum se neobnovuje.
- Rekvizity mají dotvářet starou observatoř, ne slibovat další opravitelné stroje. Odpad má mít fyzický důvod a další využití; optická hádanka sama nepotřebuje umělé střepy.

#### Otevřené návrhy — neimplementováno

- Starý dřevěný zajišťovací klín z kabinetu jako využitelný drobný nález, ne samoúčelný odpad.
- Pokud přibude ničení či obchodování s klíčovými rekvizitami, rozhodnout o záchraně rozehraného puzzle.

_Linked: The Western Observatory, Observatory Courtyard Return, Return To The Lens Workshop, Stairs To The Mirror Archive, Sealed Celestial Cabinet, Corrected Star Chart, Blue Lens, Silver Mirror, Reversed Star Chart, Surveyed Brass Telescope, Focused Brass Telescope, Incomplete Brass Telescope, Observatory Courtyard Exit, Catalogued Celestial Cabinet, Ancient Drawing Compass, Bent Armillary Sphere, Chipped Stone Bench, Blue-Grey Flagstones, Cracked Blue-Grey Flagstones, Constellation Flagstones, Crescent Flagstones, Miniature Orrery, Star Chart Rolls, Moon Specimen Tray, Loose Stardust, Jar of Stardust, Celestial Dust Catcher, Empty Glass Jar, Observatory Insight Token, Ruined Observatory, Blue-Grey Flagstones, Cracked Blue-Grey Flagstones, Constellation Flagstones, Crescent Flagstones, Miniature Orrery, Loose Stardust._

### Zarostlá svatyně — Overgrown Shrine

#### Koncept a smysl voleb

Zapomenutou svatyni lze probudit vodou nebo pročistit ohněm. Obě cesty vedou dál, ale oheň znamená vědomě zničit připravené květiny a kořeny. Popelavý oltář už vodou neobnovíš. Zahradnická zkratka schválně zesměšňuje obřadnost: kořeny nepotřebují vyplněný rituální formulář.

Svatyně navazuje na observatoř a vede dál k cisterně. Srdce propojuje průzkum s obnovou architekta. Závěrečná podoba svatyně má připomínat hráčovu volbu, aniž by mazala jeho zásahy do komnat. Hospodářské následky na Hubu zatím zůstávají návrhem.

#### Stručný návod

- **Živý obřad:** naplň džbán v prameni a zalij suchou bránu. Čerstvé květiny polož na oltář. Připravený oltář nabídne v jednoduchém UI ruční akci „Complete The Living Rite“; za jednu sekundu vznikne průchozí kvetoucí brána a živá oběť. Další voda není potřeba. Živou oběť odnes ke schránce srdce.
- **Ohnivý obřad:** v první zahradě čeká běžné nezapálené ohniště, nezapálená pochodeň i křesadlo. Zapal ohniště a od něj pochodeň, případně pochodeň zapal přímo. Hořící pochodní vypal kořenovou bránu. Na oltář pak polož čerstvé květiny a vědomě je spal pochodní. Popelavý oltář nabídne ruční akci „Complete The Fire Rite“; za jednu sekundu vznikne průchozí opálená brána a miska s popelem. Druhé zapálení oltáře není potřeba. Misku odnes ke schránce. Při prvním průchodu ohnivou branou se do existující místnosti srdce přenese požár: zeleň hoří a postupně během 5–15 sekund zůstává spálená. Soška salamandra, svícen a oba výstupní oblouky se rovnou změní na ohořelé; oba průchody zůstávají funkční. Odložené věci, pohyb rostlin i stav schránky zůstávají zachované; další vstup požár neopakuje. Hořící pochodeň po třech minutách zhasne do nezapálené, opět zapalitelné podoby; použití její čas neobnoví. Volný popel z kořenové brány zůstává pozůstatkem, není klíčem k oltáři.
- **Květiny pro obřad:** získáš je i ručním vyjmutím z osazeného květináče nebo nůžkami ze zalité dekorace. Čerstvé květy po deseti minutách zvadnou. Když čerstvými květinami nahradíš zvadlé v květináči nebo misce, stará kytice vypadne vedle nádoby jako Spoiled Flowers; nezmizí. Počítej s místem na odložené věci. Zvadlé květy nelze oživit vodou.
- **Zkratka:** přilož čerstvé květiny k podezřelé dutině a projdi rovnou ke schránce. K jejímu otevření stačí samotné čerstvé květiny.

Se srdcem vypadne zahradní token: rozkvetlý za živou oběť nebo samotné čerstvé květiny, spálený za popelavou oběť. Schránka se vyprázdní, odměna se neopakuje. Spálená zeleň je trvalý následek, nevyrábí suroviny ani se sama neobnovuje.

Srdce patří architektovi po osazení kružítka. Zahradní token odnes archeologovi: živá i spálená varianta otevře cisternu a zůstane pro obnovu jejího vstupu.

#### Zahradní potvůrky

Straka může přistát na hlavě všech tří probuzených kamenných potvůrek, ruční interakcí Apply/Receive straka → postavička i při svém náhodném pohybu. Tři sekundy posedí a pak odletí jako jedna živá straka; na čepici zůstane velké ptačí hovno. Do umytí postavička pouze hopká a odpočívá, nežere ani neusíná. Špína nemá časovač: odstraní ji automatická sprcha u džbánu, pramene či studny nebo ruční zalití džbánem.

Zalití společné pózy straku odežene ještě před nadělením a postavičku osprchuje. Pochodeň nebo požár ji také nechá ulétnout živou a postavička pokračuje původní ohnivou proměnou. Tyto nefatální interakce nevytvářejí náhrobek. Rozdělení společné pózy potřebuje další volnou buňku; bez místa čeká celý výstup, žádný druhý pták nevzniká. Obě nové sady mají vlastní integrovaný obrázek pro každý druh.

Každý ze tří spících kamenů má každých 30 sekund 3% šanci probudit se sám; jinak zůstává kamenem. Po probuzení používá původní cyklus hopsání, pauz a usínání. Při místním požáru se sám neprobouzí.

Když potvůrka při hopsání najde plný malovaný džbán, pramen nebo studnu, tři sekundy se radostně sprchuje a potom zase hopká. Ze džbánu spotřebuje vodu a nechá prázdný džbán; pramen a studna zůstávají zachované. Džbánem ji lze osprchovat také ručně. Sprchovací podoba má vlastní obrázek pro každý druh a zachovává reakci na pochodeň i požár oltáře.

Tři kamenné potvůrky při hopsání snědí čerstvé i zvadlé volné květiny; kytku jim lze dát také ručně. Tři sekundy žvýkají, dvacet sekund spokojeně sedí s plným břichem a potom zase hopsají.

Zapálená pochodeň promění probuzenou, žvýkající nebo napapanou potvůrku v nasranou hořící variantu. Pět sekund stojí a pak z ní trvale vznikne společný Ember Imp. Totéž se stane, pokud ji zastihne požár oltáře. Démonek se zatím pouze potuluje: neusíná, nežere květiny ani nezapaluje okolí. Zapalování zahrady démonkem je pouze budoucí nápad. Všechny žrací, napapané a hořící pózy mají vlastní artwork.

#### Otevřené návrhy

- **Záchrana postupu:** jak napravit ztrátu nutné rekvizity nebo unikátního nálezu bez resetu dungeonu a opakovaného získávání odměn? Samotná obnova přístupu nestačí.
- **Následky na Hubu:** volba vody či ohně by přinesla semeno pro konečný porost. Živá varianta nabízí menší bezpečnou sklizeň, opálená více dřeva s rizikem Corruption. Očištění vodou může být kompenzací, musí však ponechat hmotný zbytek. Před zapojením vyřešit dosažitelný úklid i po ztrátě přístupu a zabránit farmení semen či užitečného odpadu.
- **Kompozice:** zhutnit prázdné plochy, více pracovat do šířky a odlišit charakter jednotlivých komnat.

_Linked: The Overgrown Shrine, Dew Spring, Empty Painted Pitcher, Painted Pitcher With Water, Thirsting Root Gate, Living Root Arch, Scorched Root Arch, Flowers, Shrine Ash Sign, Neglected Ritual Altar, Flowering Root Gate, Ember Root Gate, Living Shrine Offering, Fired Shrine Offering, Suspicious Root Hollow, Gardeners’ Root Passage, Sealed Shrine Heart Cradle, Empty Shrine Heart Cradle, Return From The Shrine, Return To The Root Antechamber, Return To The Ritual Garden, Shrine Courtyard Exit, Altar With First Flowers, Altar With Shrine Ash, Shrine Living Completion, Shrine Fire Completion, The Living Shrine, The Ember Shrine, Mossy Root Bench, Weathered Stone Pillar, Campfire, Unlit Torch, Lit Torch, Flint And Steel, Terracotta Flowerpot With Flowers, Terracotta Flowerpot With Withered Flowers, Withered Shrine Offering, Spoiled Flowers, Fire Beyond The Gate, Ember Crossing The Roots, Scorched Root Gate, Blooming Garden Token, Scorched Garden Token, Charred Round Hedge, Burning Round Hedge, Charred Fern Border, Burning Fern Border, Charred Low Hedge, Burning Low Hedge, Charred Blossom Sapling, Burning Blossom Sapling, Charred Willow Sapling, Burning Willow Sapling, Charred Flowerpot, Burning Flowerpot, Charred Bonsai Planter, Burning Bonsai Planter, Charred Fern Planter, Burning Fern Planter, Charred Root Bench, Burning Root Bench, Charred Grass Stone, Burning Grass Stone, Charred Clover Stones, Burning Clover Stones, Charred Rosette Stone, Burning Rosette Stone, Charred Salamander Statue, Charred Lotus Candelabrum, Scorched Return To The Ritual Garden, Scorched Shrine Courtyard Exit, Sandstone Cap Sprout, Eating Sandstone Cap Sprout, Well-Fed Sandstone Cap Sprout, Burning Sandstone Cap Sprout, Pebble Cap Sprout, Eating Pebble Cap Sprout, Well-Fed Pebble Cap Sprout, Burning Pebble Cap Sprout, Leafstone Cap Sprout, Eating Leafstone Cap Sprout, Well-Fed Leafstone Cap Sprout, Burning Leafstone Cap Sprout, Ember Imp, Showering Sandstone Cap Sprout, Showering Pebble Cap Sprout, Showering Leafstone Cap Sprout, Magpie, Sandstone Cap Sprout With A Magpie, Sandstone Cap Sprout With Bird Droppings, Pebble Cap Sprout With A Magpie, Pebble Cap Sprout With Bird Droppings, Leafstone Cap Sprout With A Magpie, Leafstone Cap Sprout With Bird Droppings, Overgrown Shrine, Empty Painted Pitcher, Painted Pitcher With Water, Painted Offering Bowl, Dry Root Arch, Scorched Root Arch, Ember Root Gate, Blooming Overgrown Shrine, Ember Touched Overgrown Shrine, Mossy Root Bench, Stone Pillar, Burning Round Hedge, Charred Round Hedge, Burning Fern Border, Charred Fern Border, Burning Low Hedge, Charred Low Hedge, Burning Blossom Sapling, Charred Blossom Sapling, Burning Willow Sapling, Charred Willow Sapling, Burning Flowerpot, Charred Flowerpot, Burning Bonsai Planter, Charred Bonsai Planter, Burning Fern Planter, Charred Fern Planter, Burning Root Bench, Charred Root Bench, Burning Grass Stone, Charred Grass Stone, Burning Clover Stones, Charred Clover Stones, Burning Rosette Stone, Charred Rosette Stone, Blooming Garden Token, Scorched Garden Token, Charred Salamander Statue, Charred Lotus Candelabrum, Charred Garden Arch, Eating Sandstone Cap Sprout, Well Fed Sandstone Cap Sprout, Burning Sandstone Cap Sprout, Eating Pebble Cap Sprout, Well Fed Pebble Cap Sprout, Burning Pebble Cap Sprout, Eating Leafstone Cap Sprout, Well Fed Leafstone Cap Sprout, Burning Leafstone Cap Sprout, Ember Imp, Showering Sandstone Cap Sprout, Showering Pebble Cap Sprout, Showering Leafstone Cap Sprout, Sandstone Cap Sprout With A Magpie, Sandstone Cap Sprout With Bird Droppings, Pebble Cap Sprout With A Magpie, Pebble Cap Sprout With Bird Droppings, Leafstone Cap Sprout With A Magpie, Leafstone Cap Sprout With Bird Droppings._

### Abandoned Mine

Tři místnosti propojují světlo, zajištění konstrukce a jemné čtení nálezu. Výsledkem je samostatný Mine Insight Token; samotná fosilie je pracovní nález. Kamenný kanárek vedle otevřené klece zůstává tichým hornickým vtipem. Přetažením do klece vznikne její obsazená varianta; záře lucerničky zesílí z 0,26 na 0,70. Akce Take Out The Canary vrátí prázdnou klec na původní políčko a jednoho kanárka vedle; záře zeslábne. Vložení a vyndání lze opakovat bez násobení předmětů. Jde o volitelnou interakci bez vlivu na hlavní puzzle.

#### Stručné řešení

1. Archeolog spotřebuje Cistern Survey Tablet a rezervuje Cistern Insight Token při odhalení vstupu.
2. Flint And Steel rozsvítí Lamp Rack. Odhalený vozík u navijáku dovolí spustit vytažení; vozík vyloží prkna i fosilní desku. Lampy kolísají po 1200/800 ms a mohou zhasnout; znovu je rozsviť.
3. Carpenter's Workbench v jedné výrobě spotřebuje jedno prkno a vrátí pilu; vyrobí právě jednu vzpěru. Vozík obsahuje dvě prkna, takže výrobu zopakuj pro druhou opravu. Jednou oprav vstup do galerie, druhou podepři zával. Nástroje a desku přenes průchodem.
4. Zával otevři vratným krumpáčem, nebo spoj Blasting Machine s Dynamite Sticks, polož sestavený dynamit na podepřený zával a ručně odpal. Krátká sekvence zápal → záblesk → prach otevře třetí komoru. Každý ze tří stavů má interval 800 / 300 / 800 ms a jednu vlastní unit; skrytá nulová clock-interval linka unit spotřebuje a vytvoří další stav. Nepoužívá Lifetime ani časovanou produkci, takže nemá progress bar.
5. Desku na Stoneworker's Workbench opracuj kterýmkoli dlátem a očisti smetátkem. Recovered Trilobite přenes do Survey Chamber a polož na Survey Desk.
6. Přesuň Shutter Lantern vedle stolu. Páčka cykluje zavřeno → rozptýlené → úzké → zavřeno; jen blízký úzký paprsek umožní záznam. Mosazné paprsky na stole a Surveyor's Slate napovídají řešení.
7. Spusť záznam. Čistý nález potřebuje 3 s správného světla, očouzený a lehce popraskaný 6 s. Bez správného světla se čas pozastaví. Hotový stůl vydá právě jeden normální nebo očouzený token.
8. Token odnes archeologovi. Obě varianty rezervuje a vrátí; obě otevírají stejnou Forgotten Library.

#### Rozhodnutí

Povinné nástroje leží přímo u práce: Hand Saw vedle Carpenter's Workbench v Pitheadu; Pickaxe vedle závalu, Stone Chisel a Feather Duster u Stoneworker's Workbench ve Fossil Gallery. Hráč je nemusí přinášet z hubu. Křesadlo je už vedle Lamp Racku. Deska z vozíku a druhá vzpěra zůstávají součástí postupu mezi místnostmi.

Krumpáč i dynamit zůstávají alternativy. Výbuch není špatný konec: jeho mírnou cenou jsou saze, jemné praskliny a delší čtení. Sooty Survey Chamber Space reset se použije jednou při odstranění jediného závalu, ještě před vznikem vstupu; návraty a přenosy jej neopakují. Library ani její přenosné věci se nepřepisují.

Světlomet má tři konzistentní polohy páčky a vlastní širokou/úzkou masku glow; zavřená clona nemá efekt. Jeho řešení nevyžaduje další spotřební křesadlo. Dláta jsou rovnocenná a vracejí se, stejně jako smetátko. Plný Board odloží vydání tokenu do uvolnění místa.

Volitelný zkamenělý sendvič zůstává objev navíc. Jeho pozdější využití a rozebrání krabičky jsou nezapojené návrhy. Případná obnova zničeného unikátního nálezu musí odlišit ztrátu od využití či odnesení, aby nevytvářela farmu.

#### Vedlejší suroviny

Návrat po založení lávky odhalí mramor a zlato v odlišných místnostech. Mají působit jako přehlédnuté žíly při kraji, nikoli jako další stanoviště hlavního puzzle. Ruční těžba má konečnou zásobu s rezervou nad cenu lávky; nechceme nekonečnou farmu. Hlušina dává těžbě fyzický vedlejší produkt a slída propojuje návrat s původními pokusy horníků se světlem. Ložiska i materiály používají obecné obrázky sdílené s velkou Serakki. Slévárna a návaznost na lávku patří společnému závěru.

Timber Brace má vlastní obecný obrázek sestavené dřevěné podpěry s patkou, horním sedlem a diagonálním vyztužením. Původní společný obrázek prken zůstává materiálu. Jedna výroba dává jednu vzpěru z jednoho prkna; vozík obsahuje dvě prkna pro dvě samostatné opravy. Obě opravné interakce Apply/Receive vzpěru spotřebují.

_Linked: Recovered Trilobite, Return From The Mine, Return To The Pithead, Repaired Mine Support, Cracked Mine Support, Stoneworker's Workbench, Cleared Stoneworker's Workbench, Stoneworker's Workbench With Dusty Carving, Stoneworker's Workbench With Stone Slab, Strange Fossil Slab, Braced Blocked Passage, Unstable Blocked Passage, Timber Brace, Carpenter's Workbench, Petrified Miner's Sandwich, Empty Miner's Lunchbox, Miner's Forgotten Lunchbox, Mine Foreman's Warning, Abandoned Mine, Stone Block, Stone, Planks, Pickaxe, Hand Saw, Wood, Stone Chisel, Abandoned Ore Cart, Weathered Track Section, Lamp Rack, Mineral Specimen Crate, Hand Winch, Warning Gong, Round Iron Vent, Open Empty Canary Cage, Stone Canary, Mine Insight Token, Sooty Mine Insight Token, Shutter Lantern — Closed, Shutter Lantern — Diffuse, Shutter Lantern — Narrow, Survey Desk — Recorded, Survey Desk — Reading The Specimen, Survey Desk — Reading The Cracked Specimen, Survey Desk With Trilobite, Survey Desk With Cracked Trilobite, Survey Desk, Sooty Survey Desk, Passage To The Survey Chamber, Blast-Cleared Passage To The Survey Chamber, Return To The Fossil Gallery, Mine Passage — Settling Dust, Mine Passage — Blast, Mine Passage — Firing Charge, Mine Passage — Armed Charge, Dynamite, Dynamite Sticks, Blasting Machine, Surveyor's Slate, Occupied Canary Cage, Gold Ore, Marble, Marble Block, Mica Flakes, Mineral Tailings, Marble Source, Gold Ore Deposit, Marble Working Note, Gold Working Note, Abandoned Mine, Strange Fossil Slab, Ancient Trilobite Seal, Abandoned Ore Cart, Weathered Track Section, Mineral Specimen Crate, Round Iron Vent, Open Empty Canary Cage, Stone Canary, Armed Mine Passage, Mine Passage Blast, Mine Passage Dust, Mine Insight Token, Sooty Mine Insight Token, Shutter Lantern Closed, Shutter Lantern Diffuse, Shutter Lantern Narrow, Survey Desk, Survey Desk With Trilobite, Sooty Survey Desk, Survey Desk With Cracked Trilobite, Dynamite, Dynamite Sticks, Blasting Machine, Occupied Canary Cage, Marble, Marble Block, Gold Ore, Mica Flakes, Mineral Tailings, Gold Ore Deposit, Timber Brace, Marble Deposit._

### Forgotten Library

Tři místnosti propojují drobnou opravu, skutečnou knihařskou práci a vratné přepínání času. Hlavní puzzle leží uprostřed, průchody a místní rekvizity na okrajích. Třetí místnost má napravo přímý Library Courtyard Portal do nádvoří (Homeland), pro hráče i přenášené předměty. Návrat knihovnou přes druhou a první místnost zůstává volitelnou cestou; nálezy se tudy tahat nemusí.

Listy se popisují u stolu v první místnosti. Papír i první kalamář leží přímo u něj; do pracovny se přenášejí až popsané listy. Brk se vrací. Každé psaní spotřebuje celý kalamář a vrátí prázdnou lahvičku; druhý kalamář zůstává v pracovně pro opis starého ledgeru. Vedle něj leží volně přiznaný druhý brk; první brk zůstává jednorázovým nálezem z dlaždice v hale. Prázdný lis přijme složené listy; naplněný lis spotřebuje připravenou useň a vydá nejprve prázdný lis, potom knihu. Useň leží přímo v knihovně.

Kniha odhalí skrytý mechanismus police a vrátí se hráči. Obě knihovní páky mění pouze vlastní stav on/off. Příslušná skříň sleduje páku v téže místnosti podmíněným lifetime 100 ms a přes skrytý termination přechod sama vymění svůj stav na vlastním místě. Páka skříň nekonzumuje ani ji nevyrábí na pevných souřadnicích; oba předměty lze přemístit. Odnesená skříň reaguje po návratu do místnosti s příslušnou pákou. Malé hodiny s vyjímatelným kyvadlem stojí až v druhé místnosti, přímo u průchodu do archivu. Kyvadlo i kolečko z police se přenášejí už jen z pracovny do sousedního archivu. Oprava jsou dvě okamžité interakce Apply/Receive: nejdřív mosazné kolečko do neúplných hodin, potom kyvadlo do hodin s kolečkem. Každý díl se spotřebuje; teprve kyvadlo dokončí hodiny a vydá přepínač přítomnosti. Hodiny ani mezistav nemají opravnou výrobní linku.

Čas mění starý ledger, kapradinu a vybavení archivu: vzkaz, přesýpací hodiny, křeslo, hromadu knih a lampu. Každé přepnutí vyžaduje všech sedm předmětů ve správném aktuálním stáří a opravené hodiny; odnesené věci je třeba vrátit. Minulost je zachovalá, přítomnost používaná a budoucnost zašlá. V minulosti a přítomnosti lampa může svítit i nesvítit. V budoucnosti je světlo rozbité a nesvítí při žádné poloze vypínače; přepínač stále cvaká a jeho poloha zůstává při cestování časem zachovaná. Viditelné jsou vždy jen dvě cílové časové volby podle přítomné varianty lampy. Tato mechanika patří pouze místnosti Clock Archive. Polohové kotvy určují běžný drop origin, obsazené místo neblokuje přepnutí. Každý čas dovoluje obě další volby. Každé přepnutí trvá 3 sekundy; lidé ani příběhová minulost se nemění.

Hráčův opis si drží vlastní čas. V budoucnosti lze ze hřbetu původního ledgeru jednou vyloupnout Archive Chest Key. Kniha zůstane jako stav s prázdným hřbetem. Tři navazující časové stavy přepínače si odebrání klíče nesou dál: v minulosti i přítomnosti používají původní ledger, v budoucnosti vracejí prázdný hřbet. Návraty do budoucnosti další klíč nevytvoří, ani když hráč první klíč odnese. Přepis lze vytvořit před vyjmutím klíče i po něm. Truhla spotřebuje klíč, rezervuje a vrátí přepsaný deník a vydá Library Insight Token i Surveyor's Lost Journal právě jednou. Nalezený deník má pouze obrázek knihy, bez překryvu plánu. Archeolog deník spotřebuje při odhalení Haunted Castle; knihovní token hráči zůstává pro Homeward Bridge. Jejich společné návaznosti spravuje Root.

Oba historické útržky Rain Supper zůstávají beze změn. Artworky zobrazují konkrétní fyzické stavy a jsou sdílené s velkou Serakki.

Mosazná podložka pod čtenářským křeslem je drobný nález dostupný už při prvním průchodu. Hráč ji vymění za dřevěné podložení; věc nezmizí a oprava po sobě zachová viditelnou stopu. Její pozdější využití pro lávku propojuje obyčejnou údržbu s návratem ke společnému ohni. Neriin lístek patří ke křeslu, ne k odměně hlavního puzzle.

_Linked: The Forgotten Library, Empty Bookbinding Press, Sealed Survey Archive, Library Insight Token, Library Courtyard Portal, Old Brass Shim, Neri's Chair Note, Brass-Propped Reading Armchair, Wood-Propped Reading Armchair._

### The Slightly Inconvenient Underworld

Volitelná skrytá odbočka mimo archeologovu posloupnost: drobná absurdní administrativa, nikoli povinný gate postupu. Grim je unavený úředník; dokončení má fyzický význam ve světě.

#### Krátký návod

Přetáhni galerijního ducha na živou straku a vstup vzniklým vírem do čekárny. Nesený klíč ani červená koule se tím nemají ztratit.

U otevřené recepce si z bedýnky vezmi semínka, lžíci a svíčku. Semínka přetáhni na prázdné dýňové políčko; za 3 sekundy vyrostou dýně. Sklizní získáš jednu dýni a políčko bude znovu prázdné. Dýni vydlabej lžící a rozsvěť svíčkou. Vydlabaná semínka můžeš znovu zasadit nebo vrátit do bedýnky jako kompost. Bedýnka nabízí náhradní semínka, takže další pokus nevyžaduje Market ani opuštění odbočky.

Rozsvícená dýně otevře salonek. Nabídni ospalé příšerce papuče za medaili; ona se spokojeně obuje a do hubu dorazí také Grimovo oznámení o propuštění. Cestou lze přenášet i vlastní předměty.

#### Smysl rozhodnutí

Vstup je hráčova volba; náhodné setkání ducha a straky nemá hráče samo vytrhnout z rozehrané činnosti. Odbočka nesmí blokovat hlavní postup.

Odměna je jednorázový suvenýr za malé pohodlí pro unaveného místního; papuče mají fyzický význam v jeho spokojeném stavu. Návraty mají zachovat vyřešené místo a jeho obsah, nikoli sloužit jako opakovaná farma. Nástroje zůstávají k dalšímu použití a zbytky mají jednoduchý úklid.

Při zaplnění má pomoci uvolnění prostoru a opakování, nikdy částečná výplata nebo ztracený jednorázový nárok.

Čekárna působí jako veřejný úřad: přepážka, lavice a ztracené ponožky oddělují čekání od výdeje zásob. Salonek je soukromé zázemí směny s odloženými kosami, pantoflemi a ospalou lampou. Výměna za papuče patří k soukromému pohodlí salonku; výdej zásob a návraty zůstávají dostupné.

Duch bez čepičky při toulání sebere jednu volnou ponožku a nosí ji po Boardu. Nejdřív ji musí odložit do vázy; ta zachová přesnou barvu i ostatní obsah. Do práce jde až po setkání s volnou recepční čepičkou: nasadí si ji, hopká po Boardu a při nárazu do zavřené budky nastoupí. S čepičkou ponožky ignoruje. Po náhodném konci směny vypadnou ven zvlášť duch a čepička; budka ducha sama nepřivolává. Ponožky dál samy pobíhají a mohou se do vázy uklidit i bez pomoci ducha.

_Linked: Grim, The Slightly Inconvenient Underworld, Back To Perfectly Ordinary Problems, Back To The Waiting Room, Lit Enchanted Jack-o-Lantern, Carved Pumpkin, Pumpkin, Pumpkin Crate, Scooped Pumpkin Seeds, Carving Spoon, Everlasting Candle, Medal Of Mild Inconvenience, Ghost, Ghost With Red Orb, Sleepy Medal Keeper, Grim's Dismissal Notice, Grim's Off-Duty Slippers, Comfortable Medal Keeper, Empty Pumpkin Field, Ripe Pumpkin Field, Growing Pumpkin Field, Ghost Carrying Mustard Sock, Ghost Carrying Cream Sock, Ghost Carrying Purple Sock, Receptionist Cap, Ghost Wearing Receptionist Cap, Pumpkin With Curled Stem, Violet Vortex, Carving Spoon, Lit Purple Candle, Golden Pumpkin Medal, Scowling Carved Pumpkin, Lit Enchanted Jack-o-Lantern, Grim Reaper, Pumpkin Seeds, Scroll With Ghost Seal, Monster With Lantern And Medal, Monster With Lantern And Slippers, Empty Pumpkin Field, Fertilized Pumpkin Field, Pumpkin Field, Ghost Carrying Mustard Sock, Ghost Carrying Cream Sock, Ghost Carrying Purple Sock, Purple Receptionist Cap, Ghost Wearing Receptionist Cap._

### Pigments — výuka štětce a opravitelné volby

Druhá komnata má jednoduchý cyklus: nabrat modrou ze sudu, obarvit první bezbarvou kouli, umýt štětec, nabrat žlutou a obarvit druhou. Spojením koulí vznikne zelená pro stojan a průchod.

Plátno je výzdoba, nikoli magický zdroj koule. Sud se použitím vyčerpá a voda po mytí zůstává špinavá: malá lekce fyzických následků místo mizení nádob. Hráč může barvu vyplýtvat; voda a budoucí vlastní výroba dovolí experiment dál.

Použitý štětec má být čitelně neutrálně špinavý, aby šel znovu připravit. Barvení má zachovat jeden fyzický štětec, ne generovat násady. Opláchnutím hotové koule se dá opravit volba barvy; přímé malování jedné hotové barvy přes druhou jsme nezapojili.

Skutečná studna obnovuje vodu v přineseném kýblu, nevyrábí kýble z ničeho. Nezaměňovat za joke studnu s nakresleným vodním kyblíkem.

_Linked: Blue Painter's Brush, Yellow Paint Barrel, Painter's Easel, Dirty Painter's Brush, Clean Painter's Brush, Painter's Rinsing Bucket, Painter's Dirty Rinsing Bucket, Well, Clutter, Colorless Orb, Blue Paint Barrel, Empty Used Paint Barrel, Yellow Painter's Brush._

### Pigment Workshop — záměr a řešení

Třetí komnata má navázat na štětec/mytí z druhé a naučit vlastní výrobu barvy. Je self-contained pro první řešení, ne závislá na tom, zda si hráč odjinud přinesl poslední nástroj. Začíná s prázdnou troubou a prázdnými sklenicemi, hotové pigmenty/barva nejsou zdarma.

#### Stručná cesta
Naplnit dvě sklenice červeným a modrým práškem u workbenche. Nasypat do kotlíku, přidat vodu (prášky lze spojit před i po vodě). Z polena nasekat palivo, naložit troubu a zapálit. Uvařit fialovou barvu, nabrat čistým štětcem a obarvit bezbarvou kouli. Vložit ji na stojan a otevřít finální návrat. Odměny si hráč musí odnést, samotné otevření nepřenáší.

Sklenice, kýbl i kotlík fyzicky zůstávají. Umývání a studna umožní nový pokus včetně opláchnutí chybně obarvené koule. Smetátko je místní pomoc s nepořádkem; duchovi lze odebrat ukradenou kouli čistým štětcem.

Palivo je konečné: workbench dřevo nevyrábí, aby nevznikla nekonečná ekonomická díra. Dvě sklenice a rezervní polena odstranily otravnou manipulaci, nikoli zajímavou výzvu. Po vaření nebo dohoření zůstává popel; čistá trouba bez úklidu by popírala následky.

Mezistavy pigmentu zobrazují sklenici prášku jako overlay na kotlíku, ne hotovou kouli. Barevné směsi se poznají ze správného média. Scriptorium je pozdější hubová dílna od architekta, ne podmínka tohoto puzzle.

_Linked: Empty Painter's Cauldron, Painter's Cauldron With Water, Empty Glass Jar, Dirty Glass Jar, Empty Painter's Bucket, Empty Oven, Cyan Orb, Red Painter's Brush, Green Painter's Brush, Purple Painter's Brush, Red Pigment Jar, Red Dry Pigment Cauldron, Green Pigment Jar, Green Dry Pigment Cauldron, Blue Pigment Jar, Blue Dry Pigment Cauldron, Prepared Red Pigment Mixture, Red Paint Cauldron, Prepared Green Pigment Mixture, Green Paint Cauldron, Prepared Blue Pigment Mixture, Blue Paint Cauldron, Prepared Yellow Pigment Mixture, Yellow Paint Cauldron, Prepared Cyan Pigment Mixture, Cyan Paint Cauldron, Prepared Purple Pigment Mixture, Purple Paint Cauldron, Paint-Stained Cauldron, Cyan Painter's Brush, Yellow Dry Pigment Cauldron, Cyan Dry Pigment Cauldron, Purple Dry Pigment Cauldron, Cooking Red Paint, Cooking Green Paint, Cooking Blue Paint, Cooking Yellow Paint, Cooking Cyan Paint, Cooking Purple Paint, Pigment Workbench, Painter's Rinsing Bucket, Painter's Dirty Rinsing Bucket, Clean Painter's Brush, Dirty Painter's Brush, Colorless Orb, Red Orb, Green Orb, Blue Orb, Yellow Orb, Purple Orb, Well, Dormant Gallery Portal, Chromatic Scriptorium, Oven With Firewood, Burning Oven, Axe, Wood, Firewood, Flint And Steel, Oven With Ash, Feather Duster, Chromatic Scriptorium Blueprint, Color Puzzle Cyan Orb, Red Pigment Jar, Green Pigment Jar, Blue Pigment Jar._

### Společný příběh — Rain Supper

Root drží redakci propojeného příběhu; dungeon autoři před zápisem předkládají konkrétní texty. Hráčské texty jsou anglicky v Markdown descriptions přenosných čtecích Itemů, nikoli v Notes ve Studiu. Každá místnost má krátké přivítání s jemným pravdivým vodítkem a dobrovolný útržek; čtení nic neodemyká a pořadí není povinné.

#### Pevná kostra

Obyvatelé dílen kolem nádvoří chystali **Rain Supper**, společnou večeři při prvním dešti po suchém létě. Přípravy se odkládaly, protože vždy zbývala nějaká práce. Mallow, starý jezevec a truhlář, následující zimu zemřel. Bez viníka, násilí či velké katastrofy; místní prostory postupně pustly. Mallow není Ancient Architect ani žádný současný duch.

**Tess** je můra, malířka a kreslířka map. **Neri** je krtek, údržbář vody, který pracoval i v dole. Mallow byl schopný a umíněný, ne světec. Jeho společný stůl měl kratší nohu; tvrdil, že se přestane viklat, když si všichni položí lokty na desku. Neriho kamenný kanárek byl Mallowův dárek, trochu podobný bramboře.

Pozdější historický útržek v knihovně: Tess a Neri se opravdu sešli na menší večeři. Tess rozlila modrou barvu na ubrus; Neri skvrnu přikryl hrncem a ten se přilepil k látce. Mallow chyběl a přesto to byl dobrý večer. Hráč nemusí minulost zopakovat ani nikoho vzkřísit.

#### Skutečné zakončení Mini

Závěr Mini: přátelské setkání kolem věčného ohně. Stálými přáteli u ohně jsou duch, rytíř z hradu a zahradní potvůrka. Úvodní straka má své místo; pokud zahynula, drží je laskavě směšný náhrobek. Grim se připojí jen jako důsledek spojení ducha se strakou, malý démonek až po dokončení Podsvětí. Volitelní hosté nenahrazují stálé přátele. Následky se nemažou a mrtvé finále nevzkřísí. Extrémně teplé, hřejivé rozloučení, něžné dojetí a pocit přátelství; zároveň pozvánka do velké Serakki. Nové setkání navazuje na obyčejné přátelství z Rain Supper, není jeho zopakováním ani vzkříšením Mallowa. Žádný dungeon nepíše vlastní definitivní konec celého příběhu.

#### Hlasy a rozdělení

Galerie: přípravy a Tessiny barvy. Cisterna: Neriho řemeslo a obyčejná zanedbaná údržba. Důl: Mallowova práce, spor o stůl a kanárek. Svatyně: zahrada, ztráta a další péče; zde lze výslovně potvrdit úmrtí. Observatoř: Tessiny přesné výpočty a nepřesný život, čajový kruh mylně zakreslený jako měsíc. Hrad: zapůjčené deky/světlo a potřeby lidí ve službě, vlastní rodinní duchové nejsou Mallow. Knihovna propojí původní pozvání a pozdější večeři. Podsvětí: laskavá byrokracie odchodů, reklamace promarněného večera, žádné vracení mrtvých; Grim není vrah ani morální soudce.

Konkrétní drobnosti a odlišné formy zápisů mají přednost před vysvětlováním tématu. Žádný vyvolený, tajné spiknutí, abstraktní barvy emocí ani motivační hesla. Nové velké postavy, změny minulosti a konce hry patří nejprve do společné redakce. Herní outcomy zůstávají hráčovou volbou s fyzickými následky, ne známkou dobra/zla. Tato poznámka drží jen koncept a rozhodnutí; texty, layouty a pravidla patří do hry.

### Výtvarný standard Mini

Barevnou referencí je strom a skála z úvodní mýtiny pod stejným světlem. Tlumené přírodní tóny nechávají prostor barevným akcentům, které hráč potřebuje rozeznat. Nové assety posuzujeme vedle referencí na Boardu za denního i místního světla.

Do základní kresby patří jemné lokální zastínění ve spárách, pod překryvy a v kontaktech uvnitř objektu. Směrové stíny patří světlu ve scéně. Normála popisuje tvar a musí sedět na kresbu. Drsnost, kovovost a odlesk ladíme podle povrchu napříč assety. Emisi kreslíme jen na části, které samy září.

Obvod interiérů naznačujeme skutečnými izometrickými úseky zdí. Vyšší díly patří dozadu, nízké do popředí. Hráč si je může přestavět; při návrhu místnosti necháváme průchody a pracovní střed čitelné.

Světlo má jeden neutrální základ. Emise rozsvítí povrch, Glow vykreslí záři a fyzický zdroj nasvítí okolí. Tma v dungeonu má slabé okolní světlo, aby v něm předměty nezmizely.

_Linked: Tree, Rocks, Tree Albedo, Stone Source Albedo._

### Odložené materiály trpaslíka

Na výslovné přání jsou nové podoby pro večerní práci zatím zapojené pouze s barevným artworkem a konstantami materiálu. Doplnit kompletní mini-PBR mapy po odsouhlasení chování. Původní čtyři schválené podoby už mapy mají.

_Linked: Dwarf, Dwarf With Flint And Steel._
