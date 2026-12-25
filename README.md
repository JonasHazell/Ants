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

20 indata → 10 dolda noder → 8 utdata, med tanh, totalt 298 vikter (`src/brain.js`).

| Myran känner | Myran styr |
| --- | --- |
| Doft: styrka, sida (höger +, vänster −), typ och åt vilken sida typen drar mot 1 | Sväng |
| Närmaste mat: sida och giftlukt | Fart |
| Närmaste fiende: närhet | Släpp doft (över 0), och vilken typ (−1 till 1) |
| Möte: 0,5 om den rör en myra, 1 om den myran bär mat | Anfall (över 0) |
| Om den bär mat, och hur bra maten är | Ta mat (över 0) |
| Boet: sida och framåt, enligt myrans egen osäkra uppfattning | Två minnesvärden |
| Om ynglet behöver vård (bara i boet), dagsljus | |
| Energi, hälsa, ålder, medfödd läggning, två minnesvärden | |

Vad dofttyperna betyder bestäms av vikterna. Dofter som möts på samma plats blandas. Att lämna mat och äta i boet sker automatiskt.

## Världen

- **Storlek:** 260 enheter tvärs över. Maten ligger minst 32 enheter från boet och syns på bara 6 enheters håll. "Hela världen" visar letandet uppifrån (djuren ritas då större).
- **Hemsinne:** myran räknar ut var boet ligger från hur den gått. Felet växer med sträckan och nollställs inom 11 enheter från boet.
- **Doft:** typ −1 har cirka 7 sekunders halveringstid, typ 1 cirka 60. Värme skyndar på.
- **Mat:** frön (värde 0,5), blåbär (1), byte (1,4) och socker (1,8).
- **Gift:** flugsvamp dödar den som tar en bit. Giftbete luktar svagt och förgiftar förrådet, så att både myror och larver kan dö. Giftsav skadar alla i närheten.
- **Livscykel:** drottningen lägger ägg när det finns mat. Larver kräver mat, och växer fort bara om myror i boet sköter dem. Myror dör av ålder efter 5–8 minuter.
- **Kontakt:** myror tar plats, känner på varandra och matar hungriga kamrater.
- **Dygn:** 3 minuter. Kyla gör myrorna långsamma, och spindlarna är mest aktiva på natten.
- **Spindlar** jagar myror och stjäl ur förrådet. De har 45 i hälsa, så det krävs flera myror för att fälla dem. En fälld spindel blir mat.
- Doftpartiklarna ritas direkt ur samma doftfält som myrorna luktar på.

## Träna om standardhjärnan

`npm run train` kör en evolutionsalgoritm utan grafik och skriver över `src/trained.js`.

## Filer

- `src/sim.js` – simuleringen, utan beroende till grafiken
- `src/brain.js` – nätverket, slump, mutation, textformat
- `src/render.js`, `src/models.js` – 3D-vyn
- `src/main.js`, `src/ui-brain.js` – gränssnittet
