# Háziszabály — Helyi hálózatos (LAN) társasjáték-gyűjtemény + Android APK

Négy kézzel megtervezett, 100%-ban magyar nyelvű társasjáték egy asztal köré — **Android APK-ként (beépített szerverrel és GitHub Auto-Updaterrel)**, valamint böngészőből **Android és iOS (iPhone)** telefonokra is, telepítés és internet nélkül, ugyanazon a Wi-Fi-n vagy telefonos hotspoton.

## A 4 beépített játék

1. **Fedősztori** *(3–10 fő · Blöff és lebuktatás)* — 18 db 4×4-es magyar témakártya, egyszavas nyomok, vita, szavazás és *Utolsó esély* tipp.
2. **Ráhangoló** *(2–10 fő · Spektrum és asszociáció)* — 50 éles magyar spektrumpár, tapintható félkörös SVG tárcsa és egyidejű leleplezés.
3. **Hamisítvány** *(3–10 fő · Rajzolás és cím-szabotázs)* — 60 abszurd rajzfeladat, risográf érintéses rajzvászon, kamucím-írás és galéria-szavazás.
4. **Nyomás alatt** *(2–10 fő · Belső óra, idegharc és becslés)* — Vakon megállítandó stopper, élő idegharc-szorzó és 36 ellenőrzött becslési tény *Dupla vagy semmi* téttel.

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
