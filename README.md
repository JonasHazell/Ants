# Myrkolonin

En 3D-värld i webbläsaren där en myrkoloni letar mat, försvarar sig mot spindlar och kommunicerar med doft.
Alla myror delar samma hjärna: ett litet neuralt nätverk vars vikter du kan slumpa, ändra eller klistra in.

## Kör

```
npm start        # http://localhost:8080
npm test
```

Inget byggsteg och inga paket att installera. Three.js ligger i `vendor/`. Filerna kan läggas på vilken statisk webbserver som helst.

## Hjärnan

10 indata → 8 dolda noder → 5 utdata, med tanh, totalt 133 vikter (`src/brain.js`).

| Myran känner | Myran styr |
| --- | --- |
| Doft: styrka och sida (höger +, vänster −) | Sväng |
| Dofttyp: snittet vid antennerna, och åt vilken sida typen drar mot 1 | Fart |
| Åt vilken sida närmaste mat ligger | Släpp doft (över 0) |
| Hur nära närmaste fiende är | Vilken typ doften har, −1 till 1 |
| Om den bär mat, var boet ligger, energi | Anfall (över 0) |

Det finns ingen fast uppsättning dofter: typen är ett steglöst tal mellan −1 och 1, och vad den betyder bestäms av vikterna.
Varje ruta lagrar mängden doft och typens snitt, så dofter som möts på samma plats blandas.
Att plocka upp mat, lämna den i boet och äta där sker automatiskt när myran är på rätt plats.

## Världen

- Världen är 260 enheter tvärs över och maten ligger glest, minst 32 enheter från boet. En myra ser mat på bara 6 enheters håll, så den måste leta eller följa ett doftspår. "Hela världen" visar letandet uppifrån (djuren ritas då större).
- Mat i förrådet blir nya myror. Myror som inte äter i boet svälter.
- Spindlar jagar myror och stjäl ur förrådet. De har 45 i hälsa, så det krävs flera myror för att fälla dem. En fälld spindel blir mat.
- Doftpartiklarna ritas direkt ur samma doftfält som myrorna luktar på.

## Träna om standardhjärnan

`npm run train` kör en evolutionsalgoritm utan grafik och skriver över `src/trained.js`.

## Filer

- `src/sim.js` – simuleringen, utan beroende till grafiken
- `src/brain.js` – nätverket, slump, mutation, textformat
- `src/render.js`, `src/models.js` – 3D-vyn
- `src/main.js`, `src/ui-brain.js` – gränssnittet
