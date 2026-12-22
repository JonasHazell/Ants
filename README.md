# Karoliner

Ett strategispel i 3D från det stora nordiska kriget. Du planerar slaget på en ritad karta, trycker **Kör!** och ser det utspela sig utan att kunna ingripa. Vinner du beror på vilka order du gav.

## Starta

Spelet har inget byggsteg, men behöver en webbserver eftersom det använder JavaScript-moduler:

```sh
npm start          # python3 -m http.server 8080
```

Öppna sedan <http://localhost:8080>. Three.js ligger i `vendor/`.

## Så spelar du

1. **Slumpa fram ett slagfält**, 4, 6 eller 8 km brett. Samma kartnummer och inställningar ger samma karta.
2. **Ställ upp armén** i den gula zonen: infanteri, kavalleri och artilleri, så långt soldkassan räcker. Mot datorn är fiendens uppställning hemlig. Två spelare turas om vid samma skärm.
3. **Ge order.** Markera ett förband, eller flera med Skift.
   - *Gå hit* (dra för att välja front, högerklick är genväg), *Gräv ner er*, *Anfall*, *Vänta*. De utförs i tur och ordning.
   - *Om fienden kommer hit, gå dit*, eller villkor på avstånd, förluster eller tid. Villkoret ersätter det förbandet höll på med och utlöses en gång.
   - *När fienden är nära*: stå och skjut, gå på, eller fortsätt marschen.
4. **Kör!** Dra för att flytta kameran, högerdra för att vrida, rulla för att zooma. WASD, Q/E och mellanslag fungerar också. *Regi* låter kameran söka upp striden själv.

En armé bryter samman när mindre än 30 % av dess slagkraft är kvar. Annars avgör förlusterna och vem som håller byn i mitten.

## Bra att veta om reglerna

- Skog, kärr och vad bromsar, mest för artilleriet. Djupt vatten passeras bara vid broar och vad.
- Skog och höjder skymmer sikten. Skog, byar och skansar skyddar mot eld.
- Anfall i flank eller rygg är mycket effektiva. Kavalleri rakt mot en skans är det inte.

## Koden

| Fil | Innehåll |
| --- | --- |
| `js/world.js`, `js/path.js` | Världsgenerering, sikt och stigfinning |
| `js/sim.js` | Stridssimuleringen, deterministisk och utan grafik |
| `js/armies.js`, `js/ai.js` | Truppslag, nationer och datorgeneralen |
| `js/mapview.js`, `js/planner.js` | Kartan och ordergivningen |
| `js/battle3d.js`, `js/models.js`, `js/effects.js`, `js/sound.js` | 3D-världen, figurer, rök och ljud |
| `js/main.js` | Spelets flöde |

`npm test` kör testerna för världen och simuleringen.
