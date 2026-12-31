/**
 * Teljes, érthető magyar szabálykönyv mind a 14 játékhoz + lobby kategóriák.
 * Bármikor megnyitható a szobából ÉS játék közben is a „?” gombbal.
 */

export const GAME_CATEGORIES = [
  { id: 'all', label: 'Mind (14)' },
  { id: 'uno', label: 'UNO Kártya (3)' },
  { id: 'bluff', label: 'Blöff & Nyomozás (3)' },
  { id: 'creative', label: 'Rajz & Poén (4)' },
  { id: 'party', label: 'Buli & Káosz (4)' }
];

export const RULEBOOKS = {
  'uno-no-mercy': {
    category: 'uno',
    goal: 'Fogyaszd el elsőként a kezedből az összes lapot — VAGY maradj talpon utolsóként, miközben mindenki más kiesik 25 lappal!',
    steps: [
      'Mindenki 7 lappal kezd. Színben, számban vagy szimbólumban egyező lapot tehetsz a dobópakli tetejére.',
      'Ha nincs kijátszható lapod, a Húzás gombbal addig húzol, amíg játszható lapot nem kapsz (vigyázat a 25 lapos határra!).',
      'Ha már csak 1–2 lapod van, nyomd meg az UNO! gombot, különben bárki lefülelhet +2 büntetőlapért!'
    ],
    specials: [
      ['25 lapos Kegyelmi szabály', 'Amint bárki eléri a 25 lapot a kezében, azonnal KIESIK a körből!'],
      ['Halmozás (+2/+4/+6/+10)', 'Húzókártyára egyenlő vagy nagyobb értékű húzókártyát tehetsz bármilyen színben — a büntetés összeadódik!'],
      ['7-es lap', 'Kötelezően kiválasztasz egy játékost, és teljes kezet cserélsz vele.'],
      ['0-s lap', 'Minden aktív játékos továbbadja a teljes kezét a kör irányába!'],
      ['ALL (Szín kidobása)', 'A kezedben lévő ÖSSZES azonos színű lapot egyszerre kidobod!'],
      ['⊘⊘ (Mindenki kimarad)', 'Mindenki más kimarad, így azonnal újra te jössz!'],
      ['⇄+4 (Fordító +4)', 'Megfordítja az irányt ÉS +4 lapot ad a halmozott büntetéshez!']
    ]
  },
  'uno-flip': {
    category: 'uno',
    goal: 'Szabadulj meg elsőként az összes lapodtól egy kétoldalas pakliban, ahol egyetlen FLIP! kártya mindent a feje tetejére állít!',
    steps: [
      'A játék a Világos oldalon indul (piros, kék, zöld, sárga) 7-7 kétoldalas kártyával.',
      'Színben, számban vagy szimbólumban egyező lapot játszhatsz ki; ha nem tudsz, 1 lapot húzol.',
      'Bármelyik FLIP! lap kijátszásakor az egész asztal és MINDENKI keze átfordul a Sötét oldalra (majd egy újabb FLIP!-nél vissza)!'
    ],
    specials: [
      ['FLIP! (Átfordító)', 'Világos ↔ Sötét oldal váltás! Mindenki kezében lévő lapok másik oldala lép érvénybe.'],
      ['Világos oldal (+1 / Joker +2)', 'Enyhébb büntetések, amíg világos a pálya.'],
      ['Sötét oldal: +5', 'A következő játékos azonnal 5 lapot húz és kimarad!'],
      ['Sötét oldal: ⊘⊘ (Mindenki kimarad)', 'Minden ellenfeled kimarad — azonnal újra te jössz!'],
      ['Sötét oldal: +SZÍN (Joker Színhúzó)', 'Választasz egy sötét színt; a következő játékos addig húz, amíg azt a színt ki nem húzza!']
    ]
  },
  'uno-all-wild': {
    category: 'uno',
    goal: 'Villámgyors, színek nélküli UNO káosz: fogyaszd el elsőként a lapjaidat a piszkos akciókártyák okos időzítésével!',
    steps: [
      'Minden egyes lap Joker — a körödben BÁRMELYIK lapodat leteheted szín- és számegyeztetés nélkül.',
      'A stratégia az akciókártyák időzítésén múlik: mikor dobsz célzott +2-t vagy kézcserét az élen állóra?',
      '1–2 lapnál ne felejtsd el megnyomni az UNO! gombot!'
    ],
    specials: [
      ['W (Sima Joker)', 'Bármikor kijátszható alapkártya.'],
      ['🎯+2 (Célzott +2)', 'Te választod ki, KINEK adsz 2 büntetőlapot az asztalnál!'],
      ['SWAP (Kötelező kézcsere)', 'Kiválasztasz egy játékost és elcseréled vele a teljes kezedet!'],
      ['⊘×2 (Dupla kimarad)', 'Egyszerre a következő KÉT játékost átugorja!'],
      ['+2 / +4 / ⊘ / ⇄', 'A következő játékos húz és kimarad, kimarad, vagy irányt vált a kör.']
    ]
  },
  'cover-story': {
    category: 'bluff',
    goal: 'A Beavatottak célja lebuktatni az egyetlen Beépültet; a Beépült célja észrevétlennek maradni vagy eltalálni a titkos mezőt!',
    steps: [
      'Mindenki ugyanazt a 4×4-es témakártyát látja, de csak a Beavatottaknál van kiemelve a 16-ból az 1 titkos mező.',
      'Körben mindenki ír egy 1–2 szavas nyomot. Ne légy túl egyértelmű (mert a Beépült rájön!), de túl homályos se (mert rád gyanakszanak!).',
      'Hangos asztali vita után mindenki szavaz a gyanúsítottra. Ha a Beépült bukik le, még 1 utolsó tippel eltalálhatja a titkos mezőt és ellophatja a győzelmet!'
    ],
    specials: [
      ['Beépült megúszta', '+3 pont a Beépültnek (döntetlen szavazásnál is megússza!).'],
      ['Utolsó esély találat', 'Ha a lebukott Beépült rábök a titkos mezőre: +2 pont neki, +1 a jó szavazóknak.'],
      ['Beavatottak győzelme', 'Ha a Beépült elhibázza: +3 pont a jó szavazóknak, +1 a többi Beavatottnak.']
    ]
  },
  'impostor': {
    category: 'bluff',
    goal: 'Szúrd ki az egyetlen Imposztort, aki egy majdnem ugyanolyan, de mégis más szót kapott a telefonjára!',
    steps: [
      'Mindenki kap egy titkos szót — de senki nem tudja előre biztosan, hogy az övé-e a kisebbségi (Imposztor) szó!',
      'Körben mindenki mond egyetlen szót, ami illik a saját szavára.',
      'Vita és kiszavazás: ha az Imposztort szavazzátok ki, a Civilek nyernek — különben az Imposztor viszi a kört!'
    ],
    specials: [
      ['Imposztor elkapva', '+3 pont a helyes szavazóknak (+1 a többi civilnek).'],
      ['Ártatlan kiszavazva', '+3 pont az Imposztornak!']
    ]
  },
  'drinktionary': {
    category: 'bluff',
    goal: 'Találd el valódi ritka magyar szavak igazi jelentését, és verd át a többieket a saját szótárszerű kamu definícióddal!',
    steps: [
      'Megjelenik egy valódi, ritka magyar szó vagy tájszó (pl. Gánica, Firhang, Fityula).',
      'Mindenki ír hozzá egy meggyőző, szótár-stílusú hamis jelentést — az igazi definíció titokban belekeveredik.',
      'Mindenki szavaz (saját kamura nem lehet!), majd kiderül, ki talált rá az igazira és ki dőlt be kinek!'
    ],
    specials: [
      ['Igazi definíció eltalálása', '+2 pont.'],
      ['Sikeres átverés', '+2 pont MINDEN egyes játékosért, aki a te kamu jelentésedre szavazott!']
    ]
  },
  'broken-phone': {
    category: 'creative',
    goal: 'Add tovább a mondatokat rajzban, a rajzokat tippben — és nevessétek halálra magatokat a végén, hová torzult a lánc!',
    steps: [
      '1. lépés: Mindenki ír egy elborult, rajzolható magyar mondatot (vagy kér 1 kattintással ötletet).',
      'A füzetek körbejárnak: páratlan lépésben lerajzolod a kapott mondatot, páros lépésben megtippeled a kapott rajzot.',
      'A végén együtt végiglapozzátok az összes füzetet (Lánc-mozi), és megszavazzátok, ki törte el legdurvábban a láncot!'
    ],
    specials: [
      ['Láncbontó szavazás', 'Minden füzetnél rábökhettek arra a lépésre, ahol kisiklott a történet!'],
      ['Automatikus mentés', 'Ha lejár a rajzidő, a félkész rajzod is automatikusan bekerül a füzetbe.']
    ]
  },
  'counterfeit': {
    category: 'creative',
    goal: 'Rajzold le felismerhetően a titkos feladatod — mások képeihez pedig írj olyan kamucímet, amire mindenki bedől!',
    steps: [
      'Mindenki egyszerre kap egy abszurd magyar rajzfeladatot és 60 másodpercet az ujjával való rajzolásra.',
      'Egyenként kiállítjuk a műveket: a művész kivételével mindenki ír egy hihető kamucímet.',
      'Szavazás az eredeti feladatra — pont jár a felismerésért, a jó rajzért ÉS minden átvert szavazóért!'
    ],
    specials: [
      ['Eredeti cím eltalálása', '+2 pont a szavazónak, +1 pont a művésznek minden felismerő után.'],
      ['Kamucím csapda', '+2 pont minden játékosért, aki a te hamis címedre szavazott!']
    ]
  },
  'quiplash': {
    category: 'creative',
    goal: 'Írd a legütősebb poént az 1v1 párbajokban, és söpörd be az asztal szavazatait!',
    steps: [
      'Mindenki kap 2 elborult felvetést — minden felvetést egy másik titkos ellenfél is megkap.',
      'Ezután 1v1 párbajban jelenik meg a két névtelen válasz, a többiek pedig megszavazzák a viccesebbet.',
      'Aki több szavazatot kap, megnyeri a párbajt!'
    ],
    specials: [
      ['Párbaj győzelem', '+2 pont + 1 pont minden kapott szavazatért.'],
      ['Telitalálat (0-ás söprés)', '+1 bónuszpont a győztesnek — a 0 szavazatos vesztes Feles módban teljes felest iszik!']
    ]
  },
  'dial-in': {
    category: 'creative',
    goal: 'Hangolódjatok egy hullámhosszra! A Rádiós egyetlen nyomából találjátok el, hol áll a rejtett célzóna a két véglet között.',
    steps: [
      'Minden körben egy Rádiós látja a két véglet közötti félkörös tárcsán a piros/kék célzónát.',
      'A Rádiós ad egy szellemes példát vagy nyomot, ami szerinte pont arra a pontra esik.',
      'Mindenki más eltekeri a saját telefonján a mutatót, majd egyszerre lebben fel a függöny!'
    ],
    specials: [
      ['Telitalálat (±4%)', '+4 pont!'],
      ['Hajszál híján (±10%)', '+3 pont.'],
      ['Zónában (±17%)', '+2 pont. A Rádiós az asztal átlagos pontossága alapján kap pontot!']
    ]
  },
  'most-likely': {
    category: 'party',
    goal: 'Derüljön ki, kit tart az asztal a legvalószínűbbnek a legkínosabb és legviccesebb helyzetekre!',
    steps: [
      'Minden körben felbukkan egy „Ki a legvalószínűbb…” kérdés.',
      'Mindenki titokban rábök egy játékosra az asztalnál.',
      'Egyszerre fordulnak fel a szavazatok — aki a többséggel szavazott, +1 pontot kap!'
    ],
    specials: [
      ['Egyértelmű győztes', 'Buli módban a legtöbb szavazatot kapó játékos iszik egy felest.'],
      ['Döntetlen csapda', 'Holtverseny esetén MINDENKI iszik, aki a holtversenyben állókra szavazott!']
    ]
  },
  'heads-up': {
    category: 'party',
    goal: 'Tartsd a telefont a homlokodhoz és találj ki minél több magyar szót 60 másodperc alatt!',
    steps: [
      'Az aktív játékos választ egy paklit (pl. Magyar bulipakli, Kínos helyzetek, Állatok) és elindítja a 60 másodpercet.',
      'A többiek körülírják vagy elmutogatják a képernyőn lévő szót — kimondani tilos!',
      'Jobb gomb (TALÁLT) = +1 pont, Bal gomb (PASSZ) = ugrás a következő szóra (Feles módban 1 korty!).'
    ],
    specials: [
      ['Mindenki sorra kerül', '1-1 teljes 60 másodperces menet jut mindenkinek.'],
      ['Végelszámolás', 'A legkevesebb találatot szerző játékos Buli módban iszik egy felest!']
    ]
  },
  'fishbowl': {
    category: 'party',
    goal: 'Gyűjtsön több pontot a csapatod 3 egyre őrültebb fordulón át — pontosan ugyanazzal a cetlikupaccal!',
    steps: [
      'Mindenki bedob 3 saját nevet, belső poént vagy kifejezést a közös kalapba. A játék két csapatra oszt (Cinóber vs. Kobalt).',
      '45 másodperces körökben váltják egymást a csapatok, amíg ki nem ürül a kalap, majd minden cetli visszakerül a következő fordulóra.',
      '1. forduló: Szabad körülírás · 2. forduló: CSAK EGY SZÓ · 3. forduló: Néma mutogatás!'
    ],
    specials: [
      ['Ugyanaz a kalap', 'Figyelj jól az 1. fordulóban, mert a 2. és 3. fordulóban pontosan ugyanezek a szavak jönnek vissza!'],
      ['Csapatgyőzelem', 'A győztes csapat minden tagja +4 pontot kap — a vesztes csapat iszik!']
    ]
  },
  'under-pressure': {
    category: 'party',
    goal: 'Hat pörgős, valós idejű reflex-, ideg- és becslési kihívás, ahol mindenki egyszerre versenyez!',
    steps: [
      'Belső óra: indítsd el a stoppert, ami 2 mp után eltűnik — állítsd meg vakon a pontos célidőnél!',
      'Idegharc: valós időben kúszik felfelé a nyeremény (+1..+7 p). Nyomd meg a KISZÁLLOK gombot, mielőtt eldurran!',
      'Sacc és duplázás: ellenőrzött, meglepő tények becslése — választhatsz Biztos (×1) vagy Dupla (×2) tétet!'
    ],
    specials: [
      ['Mesterlövész bónusz', 'Belső órában ±0,25 mp-en belüli győzelemnél +1 extra pont jár!'],
      ['Dupla vagy semmi', 'Becslésnél a ×2 duplázza a nyereményt (+6 p!), de ha nem vagy top 2-ben, -1 pontba kerül.']
    ]
  }
};
