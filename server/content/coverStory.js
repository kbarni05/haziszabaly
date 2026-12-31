/**
 * FEDŐSZTORI — 18 db kézzel válogatott 4×4-es magyar tábla.
 * Minden tábla 16 tematikusan összecsengő elemet tartalmaz, így az egyszavas nyomok
 * egyszerre jelentenek valódi blöff-kihívást és okos következtetést.
 */
export const COVER_STORY_BOARDS = [
  {
    id: 'kifogasok',
    title: 'Kifogások késéshez',
    items: [
      'Lerobbant a villamos', 'Elaludtam', 'Nem találtam a kulcsom', 'Dugó volt a hídon',
      'Bezártam magam', 'Kifolyt a kávé', 'Megállított a szomszéd', 'Lemerült a telefonom',
      'Nem jött a busz', 'Szakadt az eső', 'Rossz irányba szálltam', 'Kiszakadt a cipőm',
      'Várni kellett a futárra', 'Elment az áram', 'Nem indult az autó', 'Elfelejtettem az órát'
    ]
  },
  {
    id: 'kesztyutarto',
    title: 'Kesztyűtartó-leletek',
    items: [
      'Parkolójegy 2019-ből', 'Lejárt rágó', 'Kék betétlap', 'Jégkaparó',
      'Kifakult napszemüveg', 'Szivargyújtós töltő', 'Száraz nedves törlőkendő', 'Aprópénz',
      'Kézikönyv németül', 'Tartalék izzó', 'Számla a benzinkútról', 'Golyóstoll kupak nélkül',
      'Láthatósági mellény', 'Régi CD lemez', 'Műanyag kanál', 'Kézfertőtlenítő'
    ]
  },
  {
    id: 'balaton',
    title: 'Balatoni nyár',
    items: [
      'Sajtos-tejfölös lángos', 'Gumimatrac', 'Vízibicikli', 'Szúnyogriasztó',
      'Főtt kukorica', 'Kék-fehér csíkos napernyő', 'Komp Szántódnál', 'Hekk papírtálcán',
      'Móló naplementekor', 'Túl hangos strandrádió', 'Kipukkadt strandlabda', 'Hűtőtáska',
      'Viharjelző lámpa', 'Homokos papucs', 'Retro fagyizó', 'Kékszalag vitorlás'
    ]
  },
  {
    id: 'ejfeli-konyha',
    title: 'Éjféli konyhai bűnök',
    items: [
      'Kiskanálnyi Nutella', 'Hideg pizza dobozból', 'Sajt magában', 'Száraz tészta rágcsálva',
      'Párizsi zsemle nélkül', 'Savanyú uborka üvegből', 'Kávé este tizenegykor', 'Túlpirított melegszendvics',
      'Tejföl kanállal', 'Maradék pörkölt hidegen', 'Müzli tej nélkül', 'Csokis keksz az ágyban',
      'Vajas kenyér vegetával', 'Ropogós virsli nyersen', 'Ketchupos tészta', 'Fagyi közvetlenül a dobozból'
    ]
  },
  {
    id: 'csaladi-ebed',
    title: 'Vasárnapi családi ebéd',
    items: [
      'Aranyló húsleves', 'Rántott hús', 'Kovászos uborka', 'Mikor lesz már esküvő?',
      'Házi pálinka', 'Túl hangos tévé', 'Rizibizi', 'Fóliába csomagolt maradék',
      'Kinek a politikája', 'Nagymama kredence', 'Mákos guba', 'Kockás abrosz',
      'Sült krumpli', 'Szódásüveg', 'Délutáni szundi a kanapén', '„Egyél még, elfogysz!”'
    ]
  },
  {
    id: 'nagyi-fiokja',
    title: 'Mi van a nagyi fiókjában?',
    items: [
      'Varrókészlet kekszes dobozban', 'Régi kétforintos', 'Gyufa', 'Fekete-fehér fotó',
      'Szemüvegtok', 'Gombok üvegben', 'Kézzel írt recept', 'Szegfűszeges tasak',
      'Kötőtű', 'Műanyag bevásárlószatyor', 'Lejárt bélyeg', 'Elemlámpa elem nélkül',
      'Keresztrejtvény-újság', 'Kék tintás toll', 'Befőttesgumi-kupac', 'Régi kulcs ismeretlen zárhoz'
    ]
  },
  {
    id: 'rossz-tetko',
    title: 'Kockázatos első tetoválások',
    items: [
      'Ex neve', 'Végtelen jel', 'Kínai írásjel', 'Latin közmondás',
      'Iránytű', 'Kicsi korona', 'Farkas a hold előtt', 'Szögesdrót a felkaron',
      'Születési év római számmal', 'Vonalkód a tarkón', 'Tollpihe madarakkal', 'Pók a könyökön',
      'Rózsa tőrrel', 'Saját csillagjegy', 'Szárnyak a háton', 'Elírt angol idézet'
    ]
  },
  {
    id: 'repter',
    title: 'Reptéri jelenetek',
    items: [
      'Övlevétel a kapunál', 'Túlméretes kézipoggyász', 'Taps leszálláskor', 'Hajnali sör a kapunál',
      'Duty-free parfümfelhő', 'Késő járat', 'Elveszett bőrönd', 'Nyakpárna a homlokon',
      '100 ml-es kis zacskó', 'Középső ülés', 'Konnektorvadászat', 'Túlárazott szendvics',
      'Hangos bemondó', 'Félálomban kapukeresés', 'Sorban állás beszállás előtt', 'Ablak melletti fotó'
    ]
  },
  {
    id: 'bolhapiac',
    title: 'Bolhapiaci kincsek',
    items: [
      'Bakelitlemez karccal', 'Porcelán kutya', 'Régi fényképezőgép', 'Rozsdás biciklilámpa',
      'Bőrkabát 1984-ből', 'Üres parfümös üveg', 'Kristály hamutartó', 'Falióra inga nélkül',
      'Régi térkép', 'Képregény-köteg', 'Sárgaréz gyertyatartó', 'Társasjáték hiányzó bábuval',
      'Retro rádió', 'Ezüst kiskanál', 'Keretezett tájkép', 'Zománcos bögre'
    ]
  },
  {
    id: 'kavezo',
    title: 'Újhullámos kávézó',
    items: [
      'Zabtejes flat white', 'Matcha latte', 'Kovászos briós', 'Laptopos szabadúszó',
      'Apró márványasztal', 'Túl hangos őrlő', 'Jeges filterkávé', 'Banánkenyér',
      'Kutyatál az ajtóban', 'Belső udvari dzsungel', 'Fekete kötényes barista', 'Avokádós pirítós',
      'Csapvíz uborkával', 'Minimál neonfelirat', 'Törzsvásárlói pecsétkártya', 'Háromszáz forintos szívószál'
    ]
  },
  {
    id: 'lift',
    title: 'Kínos lift-pillanatok',
    items: [
      'Szemkontaktus kerülése', 'Fokhagymás lángos szaga', 'Minden emeleten megáll', '„Melyikre?” – „Ugyanoda”',
      'Kínos időjárás-beszélgetés', 'Szakadó térerő', 'Halk liftzene', 'Kutyával együtt szűk helyen',
      'Becsapódó ajtó előtti sprint', 'Tükörben igazított haj', 'Félrenyomott gomb', 'Hangos telefonbeszélgetés',
      'Hatalmas IKEA-doboz', 'Furcsa nyikorgás', 'Búcsúzás rossz emeleten', 'Kínos csend négy emeleten át'
    ]
  },
  {
    id: 'fesztival',
    title: 'Fesztivál túlélőkészlet',
    items: [
      'Füldugó', 'Powerbank', 'Gumicsizma', 'Karszalag vágás nélkül',
      'Sátor a tűző napon', 'Meleg ásványvíz', 'Csillámpor', 'Övtáska',
      'Toi-Toi sor', 'Készpénzmentes kártya', 'Pólóba kötött pulóver', 'Reggeli kávé a fűben',
      'Porfelhő a nagyszínpadnál', 'Elveszett barát keresése', 'Műanyag repohár', 'Hajnali gyros'
    ]
  },
  {
    id: 'hazudnak',
    title: 'Mire bólogat mindenki, pedig nem érti?',
    items: [
      'Kriptovaluta', 'Borkóstolós jelzők', 'Kvantumfizika', 'Autó motorháztető alatt',
      'Inflációs ráta', 'Modern művészet', 'Adóbevallás melléklete', 'Sakk-megnyitások',
      'Kávépörkölési profil', 'Foci les-szabály', 'Részvénypiac', 'Felhőalapú szerver',
      'Általános szerződési feltételek', 'Kottaolvasás', 'Bírósági végzés', 'Wi-Fi router beállítás'
    ]
  },
  {
    id: 'elso-randi',
    title: 'Első randi forgatókönyvek',
    items: [
      'Séta a Duna-parton', 'Kínos számlafizetés', 'Három óra kávé felett', 'Ex emlegetése',
      'Közös kutyasétáltatás', 'Mozi első találkozón', 'Szabadulószoba', 'Borkóstoló',
      'Túl hangos bár', 'Múzeumlátogatás', 'Közös főzés', 'Biciklitúra',
      'Romkocsma', 'Társasjáték-kávézó', 'Koncert', 'Kínos búcsúölelés'
    ]
  },
  {
    id: 'gyanus-szakmak',
    title: 'Különös foglalkozások',
    items: [
      'Kéményseprő', 'Búvár-hegesztő', 'Parfümőr', 'Magánnyomozó',
      'Toronyóra-javító', 'Kaszkadőr', 'Állatpszichológus', 'Bűvészasszisztens',
      'Sommelier', 'Műkincsbecsüs', 'Légiforgalmi irányító', 'Sminkmester',
      'Szinkronszínész', 'Kutyakozmetikus', 'Hőlégballon-pilóta', 'Könyvrestaurátor'
    ]
  },
  {
    id: 'videoteka',
    title: '90-es évek hangulata',
    items: [
      'VHS kazetta visszatekerve', 'Tamagotchi', 'Betelefonálós műsor', 'Betárcsázós modem',
      'Walkman ceruzával', 'Floppy lemez', 'Képcsöves tévé', 'Telefonfülke kártyával',
      'Polifonikus csengőhang', 'Kazettás magnó', 'Rágógumi-matrica', 'Kábeltévé műsorújság',
      'Diavetítő', 'Tazos korong', 'Fényképelőhívás tekercsről', 'Kék-sárga sportmelegítő'
    ]
  },
  {
    id: 'iroda',
    title: 'Irodai ökoszisztéma',
    items: [
      'Közös hűtő rejtélyes doboza', '„Ez lehetett volna egy e-mail”', 'Elakadt nyomtató', 'Klímaháború',
      'Konyhai kávéfőző-sor', 'Péntek négyórás meeting', 'Post-it a monitoron', 'Névtelen szülinapi torta',
      'Némított mikrofon', 'Túl hangos billentyűzet', 'Állítható asztal', 'Közös Excel-tábla',
      'Túl erős parfüm', 'Tűzriadó-próba', 'Csapatépítő sörözés', 'Hétfő reggeli sóhaj'
    ]
  },
  {
    id: 'csomagtarto',
    title: 'Gyanús csomagtartó-tartalom',
    items: [
      'Ásó', 'Szürke ragasztószalag', 'Fekete szemeteszsák', 'Kötél',
      'Vödör és szivacs', 'Munkáskesztyű', 'Elemlámpa', 'Üres benzineskanna',
      'Kockás pokróc', 'Összecsukható szék', 'Kézi fűrész', 'Gumicsizma',
      'Bikakábel', 'Nagy műanyag láda', 'Üres sörösrekesz', 'Horgászbot'
    ]
  }
];
