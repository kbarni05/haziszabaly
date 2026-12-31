# Háziszabály — Helyi hálózatos (LAN) társasjáték-gyűjtemény + Android APK

Négy kézzel megtervezett, 100%-ban magyar nyelvű társasjáték egy asztal köré — **Android APK-ként (beépített szerverrel és GitHub Auto-Updaterrel)**, valamint böngészőből **Android és iOS (iPhone)** telefonokra is, telepítés és internet nélkül, ugyanazon a Wi-Fi-n vagy telefonos hotspoton.

## A 14 beépített magyar játék (+ Buli / Feles mód kapcsoló & teljes szabálykönyv)

### UNO Kártyajátékok (3 hivatalos variáns alapján)
1. **UNO: Kegyelem nélkül** *(Show ’Em No Mercy · 2–10 fő)* — 25 lapos kiesés, halmozható `+2/+4/+6/+10` büntetések, 7-0 kézcsere, *Szín kidobása* és *Mindenki kimarad*.
2. **UNO Flip!** *(Kétoldalas pakli · 2–10 fő)* — Világos és Sötét oldal 3D átfordulással, `+5`, *Mindenki kimarad* és *Joker Színhúzó*.
3. **UNO: Csak Joker!** *(All Wild · 2–10 fő)* — Minden lap Joker, *Célzott +2*, *Dupla kimarad* és *Kötelező kézcsere*.

### Blöff, Rajz, Poén & Buli játékok (11 játék)
4. **Fedősztori** *(3–10 fő · Blöff és lebuktatás)* — 18 db 4×4-es magyar témakártya, egyszavas nyomok, vita, szavazás és *Utolsó esély* tipp.
5. **Imposztor** *(3–10 fő · Undercover)* — 50 közeli magyar szópár: az Imposztor kicsit más szót kap, és körben 1-szavas nyomokból kell kiszúrni.
6. **Ki a legvalószínűbb?** *(3–10 fő · Vak szavazás)* — 55 csípős kérdés: egyszerre fordulnak fel a szavazatok; a nyertes (vagy döntetlennél a rájuk szavazók!) iszik egy felest.
7. **Kamuszótár** *(3–10 fő · Drinktionary / Balderdash)* — 40 valódi ritka magyar szó: írj kamu jelentést, rossz tipp = feles, átvert játékos = kiosztott feles!
8. **Törött telefon** *(3–10 fő · Telestrations / Gartic Phone)* — Írás → rajzolás → tippelés lánc a telefonokon, végén lánc-mozi és láncbontó feles-szavazás.
9. **Csattanó** *(3–10 fő · Poénpárbaj / Quiplash)* — 1v1 poénpárbajok magyar felvetésekre; a 0 szavazatos bukott poén teljes felesbe kerül!
10. **Homlokra!** *(2–10 fő · Heads Up!)* — 6 magyar pakli, 60 mp-es homlokos körülírás/mutogatás: passz = 1 korty, legkisebb pontszám = feles!
11. **Kalapjáték** *(2–10 fő · Celebrity / Fishbowl)* — Mindenki 3 cetlit dob a kalapba; 3 forduló (szabad körülírás → 1 szó → néma mutogatás), vesztes csapat iszik!
12. **Ráhangoló** *(2–10 fő · Spektrum / Wavelength)* — 50 magyar spektrumpár és tapintható félkörös tárcsa.
13. **Hamisítvány** *(3–10 fő · Rajz és cím-szabotázs)* — 60 abszurd rajzfeladat, risográf rajzvászon, kamucím-írás és szavazás.
14. **Nyomás alatt** *(2–10 fő · Belső óra, idegharc és becslés)* — Vakon megállítandó stopper, élő idegharc-szorzó és 36 ellenőrzött becslési tény *Dupla vagy semmi* téttel.

## Android APK használata (PC nélkül!)

1. Telepítsd a `haziszabaly-v*.apk` fájlt a [GitHub Releases](https://github.com/kbarni05/haziszabaly/releases/latest) oldalról.
2. Egyik telefonon bökj a **„Szoba indítása ezen a telefonon”** gombra — a telefon elindítja a saját beépített Wi-Fi játékszerverét!
3. A többi **Android telefon** (az APK-val) automatikusan látja az asztalt a Wi-Fi-n, a többi **iPhone (iOS Safari)** és app nélküli telefon pedig egyszerűen beolvassa a QR-kódot.

## Automatikus frissítés (GitHub Auto-Updater)

- Az app minden induláskor (és a **„Frissítés ellenőrzése”** gombbal) lekérdezi a `kbarni05/haziszabaly` GitHub Releases legfrissebb kiadását.
- Ha újabb verzió jelent meg, közvetlenül letölti az új APK-t és elindítja a frissítés telepítését.
- Új kiadás készítése:
  ```bash
  git tag v1.0.1
  git push origin v1.0.1
  ```
  A GitHub Actions workflow automatikusan lefordítja, aláírja ugyanazzal a kulccsal, és közzéteszi az új APK-t.

## PC-s / asztali szerver indítása (opcionális)

Windows-on kattints duplán az `inditas.bat` fájlra, vagy futtasd:
```bash
node server/index.js
```
Opcionális TV / laptop közös kijelző: `http://<helyi-ip>:3000/host`.
