# Vývojové snapshoty Boardu

`bridge-construction.commands.jsonl` je samostatná reference příkazů pro MCP `board_command`, nikoli vstup loaderu níže. Připraví testovací dílnu stavby lávky ve Space 1 a čistou závěrečnou mýtinu; nahrazuje jejich živý obsah. Aktuální pohled nemění — k přepnutí do Space 1 lze spustit návratovou lávku na mýtině, jejíž živé ID se přečte přes `instances`. Testovací Template není součástí běžného startu hry.

Spouštěj přes `argc mini-scenario <název> --reset` s otevřenou Serakki Mini a zapnutým lokálním MCP:

- `gallery` — dokončená galerie.
- `observatory` — galerie a observatoř.
- `shrine-living` — předchozí postup a živá zahradní větev.
- `shrine-fire` — předchozí postup a ohnivá zahradní větev.
- `cistern` — živá zahradní větev a dokončená cisterna; tabulka, token, kyblík a sklenice v hubu.
- `mine-careful` — celý předchozí postup živou zahradou a cisternou, důl dokončený krumpáčem bez dynamitu; čistý Mine Insight Token a odhalená knihovna v hubu. Tabulka cisterny je spotřebovaná, důlní průchody otevřené a průzkum zaznamenaný. Knihovna zůstává v aktuálním výchozím stavu projektu.
- `library` — navazuje na `mine-careful`, knihovna dokončená; Surveyor’s Lost Journal a Library Insight Token leží u archeologa v hubu, hrad ještě není odhalený. Knihovní průchody jsou otevřené, hodiny opravené a archiv vybraný. Třetí místnost zůstává v budoucnosti s vyjmutým a spotřebovaným klíčem, úplnou sadou časového vybavení a vráceným opisem.
- `castle` — navazuje na `library`, hrad dokončený cestou dvou dek. Deník je spotřebovaný za odhalení hradu, klíč za otevření schodiště; vrátný je přikrytý a rodinný duch spí v kolébce po vydání odměny. Obě deky jsou použité, truhly prázdné a lampičky zhasnuté. Spectral Family Seal leží na nádvoří spolu se všemi předchozími tokeny; stavba finální lávky ještě nezačala.

Každý JSONL je samostatný koncový stav. První řádek určuje scénář, hlavičky `space` rozměr a následující `spawn_item` řádky obsah Boardu. `backpack` označuje nově vytvořený vlastněný Space skutečného batohu; není to pevné runtime ID. Místnosti neuvedené ve snapshotu zůstanou v aktuálním výchozím stavu projektu.

Loader resetuje celý Board, přestaví uvedené místnosti a vrátí tě do hubu v **Manual** režimu, aby stav během prohlížení nestárl. Nehraje původní průchod a nemění herní definice. Časovače **i Units** začínají znovu na výchozích hodnotách; jde o testovací fixture, ne obnovu savegame. Po změnách obsahu mohou snapshoty potřebovat úpravu.

Port čte z běhových metadat editoru v datovém adresáři Serakki (`SERAKKI_DATA_ROOT` se respektuje); případně použij `--port PORT`. Záznam běhu ukládá do dočasného adresáře nebo na `--report PATH`. Používá sdílený writer lock. Při chybě se zastaví a nechá částečný Board k prohlédnutí; nezkouší automaticky další reset ani opakování příkazu.

Obsazený lock vypíše držitele, úkol, PID, chat a čas získání z `owner.json`; chybějící nebo nečitelné údaje označí. `Ctrl+C` (`SIGINT`) a `SIGTERM` přeruší čekající požadavek, uloží report se stavem `interrupted` a uvolní vlastní lock. Jde o best-effort úklid; už provedené Board příkazy nevrací. Cizí lock nepřebírá. `SIGKILL` úklid spustit nemůže.
