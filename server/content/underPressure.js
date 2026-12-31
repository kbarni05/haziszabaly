/**
 * NYOMÁS ALATT — Ellenőrzött, meglepő becslési kérdések + belső óra célidők.
 * Minden számadat biztos, egyértelmű, ellenőrzött tény.
 */
export const ESTIMATION_QUESTIONS = [
  {
    q: 'Hány izom mozgatja egy macska egyetlen fülét?',
    answer: 32,
    unit: 'izom',
    note: 'A macskák 32 izommal képesek közel 180 fokban elforgatni a fülüket.'
  },
  {
    q: 'Melyik évben találták fel a buborékfóliát (eredetileg tapétának)?',
    answer: 1957,
    unit: 'év',
    note: '1957-ben két mérnök eredetileg texturált műanyag tapétát akart készíteni.'
  },
  {
    q: 'Hány méter magas az Országház kupolája?',
    answer: 96,
    unit: 'méter',
    note: 'A 96 méter a 896-os honfoglalásra utal — a Bazilika is pontosan 96 méter.'
  },
  {
    q: 'Hány kilométer hosszú a Balaton légvonalban?',
    answer: 77,
    unit: 'km',
    note: 'Keszthelytől Balatonkeneséig nagyjából 77 km hosszú Közép-Európa legnagyobb tava.'
  },
  {
    q: 'Melyik évben találta fel Rubik Ernő a bűvös kockát?',
    answer: 1974,
    unit: 'év',
    note: '1974 tavaszán készült el az első fakocka prototípus Budapesten.'
  },
  {
    q: 'Hány billentyű van egy szabványos hangversenyzongorán?',
    answer: 88,
    unit: 'billentyű',
    note: '52 fehér és 36 fekete billentyű adja ki a 88-at.'
  },
  {
    q: 'Hány csontból áll egy felnőtt emberi test?',
    answer: 206,
    unit: 'csont',
    note: 'Újszülöttként közel 270, felnőttkorra viszont 206 csontra forr össze.'
  },
  {
    q: 'Hány nyakcsigolyája van egy zsiráfnak?',
    answer: 7,
    unit: 'csigolya',
    note: 'Pontosan 7 — ugyanannyi, mint egy embernek, csak egyenként 25 cm hosszúak.'
  },
  {
    q: 'Hány méter magas a Kékes, Magyarország legmagasabb pontja?',
    answer: 1014,
    unit: 'méter',
    note: 'A Mátrában található Kékes csúcsa 1014 méter magas.'
  },
  {
    q: 'Melyik évben egyesült Pest, Buda és Óbuda Budapestté?',
    answer: 1873,
    unit: 'év',
    note: '1873. november 17-én jött létre hivatalosan Budapest.'
  },
  {
    q: 'Hány méter hosszú a Széchenyi lánchíd?',
    answer: 375,
    unit: 'méter',
    note: 'A Lánchíd teljes hossza 375 méter, középső nyílása 202 méter.'
  },
  {
    q: 'Melyik évben adták át a budapesti M1-es Millenniumi Földalattit?',
    answer: 1896,
    unit: 'év',
    note: '1896-ban nyílt meg, a kontinentális Európa első földalatti vasútjaként.'
  },
  {
    q: 'Hány lapból áll egy hagyományos magyar kártyapakli?',
    answer: 32,
    unit: 'lap',
    note: '4 szín × 8 lap = 32 lap (VII-től Ászig).'
  },
  {
    q: 'Hány mező van egy klasszikus sakktáblán?',
    answer: 64,
    unit: 'mező',
    note: '8 × 8, azaz 64 világos és sötét négyzet.'
  },
  {
    q: 'Hány csont van egyetlen emberi kézfejben (csuklóval együtt)?',
    answer: 27,
    unit: 'csont',
    note: 'Mindkét kezünkben 27-27 csont dolgozik.'
  },
  {
    q: 'Melyik évben jelent meg a legendás Nokia 3310-es telefon?',
    answer: 2000,
    unit: 'év',
    note: '2000. szeptember 1-jén mutatták be, több mint 126 millió darabot adtak el belőle.'
  },
  {
    q: 'Melyik évben indult el a YouTube?',
    answer: 2005,
    unit: 'év',
    note: '2005 februárjában alapították; az első videó az állatkertben készült.'
  },
  {
    q: 'Hány kilométer hosszú a Duna a forrástól a torkolatig?',
    answer: 2850,
    unit: 'km',
    note: 'A Duna hossza kb. 2850 km, és tíz országon halad át.'
  },
  {
    q: 'Hány Celsius-fokon olvad meg a színarany?',
    answer: 1064,
    unit: '°C',
    note: 'A tiszta arany olvadáspontja 1064 °C.'
  },
  {
    q: 'Hány Celsius-fokon forr fel a víz a Mount Everest csúcsán?',
    answer: 68,
    unit: '°C',
    note: 'Az alacsony légnyomás miatt 8848 méteren már ~68 °C-on forr a víz.'
  },
  {
    q: 'Hány darabból áll egy szabványos dupla-hatos dominókészlet?',
    answer: 28,
    unit: 'dominó',
    note: 'A 0-0-tól a 6-6-ig pontosan 28 lapka alkotja.'
  },
  {
    q: 'Hány szív dobog egy polip testében?',
    answer: 3,
    unit: 'szív',
    note: 'Kettő a kopoltyúkhoz pumpálja a vért, a harmadik a test többi részéhez.'
  },
  {
    q: 'Hány maximális pont érhető el egy tökéletes bowling-játszmában?',
    answer: 300,
    unit: 'pont',
    note: '12 egymás utáni strike adja ki a 300-as tökéletes játékot.'
  },
  {
    q: 'Hány mezőből (bőrdarabból) varrták össze a klasszikus fekete-fehér focilabdát?',
    answer: 32,
    unit: 'panel',
    note: '12 fekete ötszög és 20 fehér hatszög — összesen 32 panel.'
  },
  {
    q: 'Melyik évben szabadalmaztatták a mai formájú LEGO kockát?',
    answer: 1958,
    unit: 'év',
    note: '1958. január 28-án adták be a szabadalmat; az akkori kockák ma is összepattannak az újakkal.'
  },
  {
    q: 'Melyik évben készült el a Tetris első verziója?',
    answer: 1984,
    unit: 'év',
    note: 'Alekszej Pazsitnov 1984-ben írta meg egy Electronika 60-as gépen.'
  },
  {
    q: 'Hány méter/másodperc körülbelül a hang terjedési sebessége levegőben (20 °C-on)?',
    answer: 343,
    unit: 'm/s',
    note: '20 °C-os száraz levegőben ~343 m/s (kb. 1235 km/h).'
  },
  {
    q: 'Hány időzónán átívelő ország Oroszország?',
    answer: 11,
    unit: 'időzóna',
    note: 'Oroszország 11 egymást követő időzónát fed le.'
  },
  {
    q: 'Hány ezer kilométerre van átlagosan a Hold a Földtől?',
    answer: 384,
    unit: 'ezer km',
    note: 'Az átlagos Föld–Hold távolság 384 400 km.'
  },
  {
    q: 'Hány perc van pontosan egyetlen 24 órás napban?',
    answer: 1440,
    unit: 'perc',
    note: '24 × 60 = 1440 perc naponta.'
  },
  {
    q: 'Hány óra van pontosan egy teljes hétben?',
    answer: 168,
    unit: 'óra',
    note: '7 × 24 = 168 óra.'
  },
  {
    q: 'Melyik évben lépett ember először a Holdra?',
    answer: 1969,
    unit: 'év',
    note: 'Az Apollo–11 1969. július 20-án szállt le a Holdon.'
  },
  {
    q: 'Hány pont a maximum, amit 3 nyíllal dobni lehet dartsban?',
    answer: 180,
    unit: 'pont',
    note: 'Három darab tripla 20-as = 180 pont.'
  },
  {
    q: 'Melyik évben indult az első Tour de France kerékpárverseny?',
    answer: 1903,
    unit: 'év',
    note: '1903-ban egy sportújság eladásainak növelésére találták ki.'
  },
  {
    q: 'Hány betűből áll a kis magyar ábécé (a Q, W, X, Y nélkül)?',
    answer: 40,
    unit: 'betű',
    note: 'A kis magyar ábécé 40 betűs, a nagy (Q, W, X, Y-nal) 44 betűs.'
  },
  {
    q: 'Melyik évben jelent meg az első iPhone?',
    answer: 2007,
    unit: 'év',
    note: 'Steve Jobs 2007 januárjában mutatta be, júniusban került a boltokba.'
  }
];

export const CLOCK_TARGETS_MS = [5200, 6500, 7400, 8100, 9300, 6800, 7900, 5800];

export const NERVE_LABELS = [
  'Széf-feltörés: Szállj ki, mielőtt megszólal a riasztó!',
  'Kukta-nyomás: Engedd le a gőzt, mielőtt elszáll a fedő!',
  'Bomba-hatástalanítás: Vágd el a drótot az utolsó pillanatban!',
  'Magasfeszültség: Húzd ki a dugót, mielőtt lecsap a biztosíték!'
];
