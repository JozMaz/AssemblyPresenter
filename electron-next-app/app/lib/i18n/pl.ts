import type { Dict } from "./en";

const plural = (n: number, one: string, few: string, many: string) =>
  n === 1
    ? one
    : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)
      ? few
      : many;

export const pl: Dict = {
  common: {
    cancel: "Anuluj",
    save: "Zapisz",
    saving: "Zapisywanie...",
    delete: "Usuń",
    confirm: "Potwierdź",
    clear: "Wyczyść",
    copy: "Kopiuj",
    copied: "Skopiowano",
    loading: "Wczytywanie...",
    noResults: "Brak wyników",
    results: (count, more) => `Wyniki: ${count}${more ? "+" : ""}`,
    showingFirst: (count) => `(pokazano pierwsze wyniki: ${count})`,
    clearSearch: "Wyczyść wyszukiwanie (Esc)",
    settings: "Ustawienia",
    songs: "Pieśni",
    bibles: "Biblie",
    bible: "Biblia",
    messages: "Kazania",
    hide: "Ukryj",
    sermons: "Kazania",
    sermonsLower: "kazania",
    songbooks: "Śpiewniki",
    mySongs: "Moje pieśni",
  },

  sectionTypes: {
    verse: "Zwrotka",
    chorus: "Refren",
    bridge: "Bridge",
    ending: "Zakończenie",
  },

  displayGroups: {
    songs: "Pieśni",
    bible: "Biblia",
    messages: "Kazania",
  },

  outputModes: {
    fullscreen: "Pełny ekran",
    lowerThirds: "Pasek dolny",
  },

  boot: {
    tagline: "Pieśni · Biblia · Kazania",
    starting: "Uruchamianie…",
    connecting: "Łączenie...",
    checkingForData: "Sprawdzanie danych...",
    downloadingData: (file) => `Pobieranie danych — ${file}`,
    cannotLoadData: "Nie można wczytać danych",
    connectAndRestart:
      "Połącz się z internetem i uruchom aplikację ponownie.",
    bootstrapFailed: "Nie udało się pobrać danych.",
    noCloudNoCache:
      "Chmura jest niedostępna, a na dysku nie ma kopii danych. Połącz się z internetem i uruchom aplikację ponownie.",
    tokenExpired:
      "Token stracił ważność. Poproś administratora o nowy.",
    localDataMode: "Tryb danych lokalnych",
  },

  dataSync: {
    stale: (names) =>
      `Nie udało się zaktualizować: ${names}. Używam wersji zapisanej na tym komputerze.`,
    missing: (names) =>
      `Nie udało się pobrać: ${names}. Na razie niedostępne.`,
    retry: "Aplikacja spróbuje ponownie przy następnym uruchomieniu.",
    retryLater: "Spróbuj ponownie później.",
  },

  crash: {
    appTitle: "Coś poszło nie tak",
    appDetail:
      "Projektor pokazuje ostatni obraz, dopóki nie klikniesz „Kontynuuj”. Pieśni, listy i ustawienia są bezpieczne — wystarczy ponownie otworzyć pieśń.",
    appAction: "Kontynuuj",
    panelTitle: "Nie można wyświetlić tej części",
    panelDetail: "Reszta aplikacji działa dalej.",
    panelAction: "Spróbuj ponownie",
  },

  lostScreen: {
    disconnected: (name) => `Ekran „${name}” został odłączony.`,
    comesBack:
      "Gdy go podłączysz, obraz wróci sam. Aby użyć innego ekranu, kliknij „Wyłącz” i wybierz go z listy.",
  },

  damagedSongs: {
    skipped: (names, more) =>
      `Pominięto uszkodzone pieśni: ${names}${more > 0 ? ` i jeszcze ${more}` : ""}.`,
    kept: "Pozostałe pieśni działają. Uszkodzone nie zostały usunięte.",
  },

  offers: {
    newContentAvailable: "Nowe materiały do pobrania:",
    download: "Pobierz",
    notNow: "Nie teraz",
  },

  preview: {
    toggleVisibility: (name) => `Pokaż lub ukryj podgląd wyjścia „${name}”`,
  },

  live: {
    panel: "Podpowiedzi",
    panelHint: "Pokaż lub ukryj podpowiedzi na podstawie tego, co mówi mówca",
    listen: "Słuchaj",
    stop: "Zatrzymaj",
    input: "Wejście audio",
    defaultInput: "Domyślne wejście",
    clear: "Wyczyść podpowiedzi",
    states: {
      idle: "Nie słucham",
      starting: "Uruchamianie…",
      connecting: "Łączenie…",
      listening: "Słucham",
      reconnecting: "Ponowne łączenie…",
      stopped: "Zatrzymano",
      error: "Coś poszło nie tak",
    },
    micDenied: "System nie pozwala na mikrofon — zezwól w ustawieniach systemu albo wybierz nagranie",
    loadingSermons: "Wczytywanie kazań…",
    waiting: "Czekam, aż mówca zacznie…",
    toLatest: "Wróć do najnowszych słów",
    offlineTitle: "Brak internetu, podpowiedzi nie działają",
    offlineHint:
      "Połącz komputer z Wi-Fi lub z siecią. Ten komunikat zniknie sam, gdy internet wróci.",
    empty:
      "Tutaj pojawią się wersety i cytaty z kazań, o których mówi mówca. Kliknij, aby otworzyć w środkowym panelu.",
    via: {
      reference: "Odnośnik",
      context: "W tym rozdziale",
      quote: "Cytat",
      meaning: "Podobny sens",
    },
    fromFile: "Analizuj nagranie zamiast wejścia audio",
    removeFile: "Wróć do wejścia audio",
    startAt: "Od",
    monitor: "Odsłuch",
    monitorHint: "Odtwarzaj nagranie na głos podczas analizy (domyślnie wyłączone)",
    openHint: "Otwórz w środkowym panelu, aby zobaczyć pasujący fragment",
    heard: "Usłyszano",
    paragraph: (pnum) => `¶ ${pnum}`,
  },

  saveStatus: {
    savingToCloud: "Zapisywanie w chmurze...",
    savingShort: "Zapisywanie…",
    syncedToCloud: "Zapisano w chmurze",
    saved: "Zapisano",
    localOnlyHint:
      "Brak tokenu zapisu — zapisano tylko na tym urządzeniu. Token dodasz w Ustawieniach.",
    localOnly: "Tylko lokalnie",
    cloudFailedHint:
      "Zapis w chmurze nie powiódł się — sprawdź internet albo swój token zapisu",
    cloudFailed: "Błąd chmury",
  },

  songSave: {
    publishedAdminOnly:
      "Opublikowane śpiewniki może zmieniać tylko administrator.",
    cannotMoveOutOfPublished:
      "Nie można przenieść pieśni z opublikowanego śpiewnika — może to zrobić tylko administrator.",
    copiedButRemoveFailed:
      "Skopiowano do Moich pieśni, ale nie udało się usunąć ze starego śpiewnika — pieśń jest teraz w obu.",
    movedToMySongs: "Przeniesiono do Moich pieśni",
    movedLocallyCloudFailed:
      "Przeniesiono na tym urządzeniu, ale zapis w chmurze nie powiódł się — inni nadal widzą pieśń w starym śpiewniku.",
    movedToMySongsLocal:
      "Przeniesiono do Moich pieśni (tylko na tym urządzeniu)",
    saveFailed: "Zapis nie powiódł się — nic nie zostało zmienione.",
    saveRefused:
      "Zapis został odrzucony — nic nie zostało zmienione. Sprawdź dane i spróbuj ponownie.",
    changedElsewhere:
      "Ta pieśń została w międzyczasie zmieniona na innym komputerze.",
    saveConflict:
      "Nic nie zostało nadpisane. Zapisz jeszcze raz, aby zastąpić tamtą wersję, albo zamknij edytor i otwórz pieśń ponownie, aby ją zobaczyć.",
    deleteConflict:
      "Pieśń nie została usunięta. Usuń ją jeszcze raz, jeśli na pewno ma zniknąć.",
    notSaved: "Nie zapisano",
    movedTo: (book) => `Przeniesiono do: ${book}`,
    movedToCloudFailed: (book) =>
      `Przeniesiono do: ${book} na tym urządzeniu, ale zapis w chmurze nie powiódł się.`,
    movedToLocalOnly: (book) =>
      `Przeniesiono do: ${book} (tylko na tym urządzeniu)`,
    addedButRemoveFailed: (book) =>
      `Dodano do: ${book}, ale nie udało się usunąć ze starego śpiewnika — pieśń jest teraz w obu.`,
    savedLocallyCloudFailed:
      "Zapisano na tym urządzeniu, ale zapis w chmurze nie powiódł się.",
    deleteFailed: "Nie udało się usunąć — pieśń pozostała.",
    songDeleted: "Pieśń usunięta",
    deletedLocallyCloudFailed:
      "Usunięto na tym urządzeniu, ale zapis w chmurze nie powiódł się.",
    deletedThisDeviceOnly: "Usunięto tylko na tym urządzeniu",
  },

  drawing: {
    title: "Rysunek mówcy",
    speakerDraws: "Mówca rysuje. Kolory i narzędzia poniżej zmieniają się od razu na jego laptopie.",
    speakerOnSlides: "Mówca ma teraz slajdy.",
    prepare: "Włącz mówcy rysowanie",
    backToSlides: "Przywróć mówcy slajdy",
    show: "Pokaż na ekranie",
    hide: "Schowaj z ekranu",
    turnedOff: "Pilot dla mówcy jest wyłączony.",
    notConnected: "Laptop mówcy nie jest połączony.",
    locked: "Pilot jest zablokowany. Odblokuj go na górnym pasku.",
    notAllowed: "Rysowanie jest wyłączone w uprawnieniach pilota.",
    oldVersion: "Zaktualizuj Assembly Presentera na laptopie mówcy, aby sterować rysunkiem stąd.",
    openSettings: "Otwórz ustawienia",
    scrollX: "Przesuń w lewo lub w prawo",
    scrollY: "Przesuń w górę lub w dół",
  },
  actionBar: {
    drawing: "Rysunek",
    openDrawing: "Pokaż rysunek i narzędzia mówcy",
    closeDrawing: "Zamknij rysunek",
    removeFromSelected: "Usuń z listy wybranych",
    addToSelected: "Dodaj do listy wybranych",
    editCurrentSong: "Edytuj otwartą pieśń",
    editCurrentGraphics: "Edytuj otwarty folder grafik",
    addNewSong: "Dodaj nową pieśń",
    previousPart: "Poprzednia część (↑)",
    nextPart: "Następna część (↓/spacja)",
    showText: "Pokaż tekst (X)",
    hideText: "Ukryj tekst (X)",
  },

  selectionHeader: {
    fallbackTitle: "Fragmenty",
    restore: "Przywróć to, co przed chwilą zamknięto",
    nothingToRestore: "Nie ma czego przywracać",
    unselectHint: "Zamknij — czyści tę listę i oba wyjścia",
    nothingSelected: "Nic nie jest otwarte",
    unselect: "Zamknij",
  },

  selectedPanel: {
    confirmClearTitle: "Wyczyścić listę wybranych?",
    confirmClearMessage: (count, folders) =>
      folders > 0
        ? `Z listy zniknie wszystkich pozycji: ${count} i folderów: ${folders}. Nic nie zostanie usunięte ze śpiewników, Biblii ani kazań.`
        : `Z listy zniknie wszystkich pozycji: ${count}. Nic nie zostanie usunięte ze śpiewników, Biblii ani kazań.`,
    clearAll: "Wyczyść",
    clearAllHint: "Wyczyść całą listę wybranych",
    mySongsCount: (count) => `Moje pieśni (${count})`,
    selected: "Wybrane",
    reorderHint: "Przeciągnij pozycję, aby zmienić kolejność",
    openOrGoLive:
      "Kliknij, aby otworzyć; kliknij dwukrotnie, aby wyświetlić na żywo",
    removeFromSelection: "Usuń z listy wybranych",
    empty: "Nic jeszcze nie wybrano",
    newFolder: "Nowy folder",
    newFolderHint: "Utwórz folder na liście wybranych",
    folderHint:
      "Kliknij, aby otworzyć. Kliknij dwukrotnie, aby zmienić nazwę, prawym przyciskiem – więcej opcji. Nowe pozycje trafiają do otwartego folderu",
    looseTab: "Bez folderu",
    looseHint:
      "Pozycje poza folderami. Nowe pozycje trafiają tutaj, gdy żaden folder nie jest otwarty",
    emptyFolder: "Folder jest pusty. Nowe pozycje trafią tutaj",
    pickFolder: "Wybierz folder powyżej",
    renameFolder: "Zmień nazwę folderu",
    deleteFolder: "Usuń folder",
    duplicateFolder: "Duplikuj",
    copyName: (name) => `${name} (kopia)`,
    confirmDeleteFolderTitle: "Usunąć folder?",
    confirmDeleteFolderMessage: (name, count) =>
      `Folder „${name}” zniknie z listy razem z pozycjami: ${count}. Nic nie zostanie usunięte ze śpiewników, Biblii ani kazań.`,
    dropOutOfFolder: "Upuść tutaj, aby wyjąć z folderu",
    liveInFolder: "Coś z tego folderu jest na wyjściu",
    activeInFolder: "Coś z tego folderu jest otwarte",
  },

  documentImport: {
    button: "Import",
    buttonHint:
      "Importuj dokument Word (.docx): fragmenty Biblii, cytaty z kazań i pieśni trafią do nowego folderu",
    dropHint: "Upuść tutaj dokument Word, aby go zaimportować",
    title: "Import z dokumentu",
    reading: "Czytam dokument…",
    readingSlow:
      "Pierwszy import wczytuje Biblię i kazania, może to potrwać kilka sekund",
    folderName: "Nazwa folderu",
    notesSkipped: (count) => `Pominięte notatki: ${count}`,
    selectAll: "Zaznacz wszystko",
    nothingFound:
      "W tym dokumencie nie znaleziono niczego z Biblii, kazań ani śpiewników.",
    statusOptional: "z notatek",
    statusUnsure: "sprawdź śpiewnik",
    statusJoined: "dołączone do powyższego",
    statusDuplicate: "powtórzone",
    statusMissingQuote: "nie znaleziono w kazaniach",
    statusMissingSong: "brak w śpiewnikach",
    statusMissingBible: "nie znaleziono w Biblii",
    add: (count) => `Dodaj do wybranych (${count})`,
    errorNotDocx: "Można importować tylko dokumenty Word (.docx).",
    errorLegacy:
      "Ten dokument jest w starym formacie Worda (.doc) lub jest chroniony hasłem. Otwórz go w Wordzie i zapisz jako .docx bez hasła.",
    errorUnreadable: "Nie udało się odczytać dokumentu. Może być uszkodzony.",
    errorTooLarge: "Dokument jest za duży, aby go zaimportować.",
    errorNoLibrary:
      "Biblie i kazania nie są jeszcze pobrane. Poczekaj, aż dane się wczytają, i spróbuj ponownie.",
    errorDesktopOnly: "Import dokumentów działa tylko w aplikacji na komputer.",
    errorFailed: "Nie udało się przeanalizować dokumentu.",
  },

  songRow: {
    editSong: "Edytuj pieśń",
    alreadySelected: "Już na liście wybranych",
    addToSelection: "Dodaj do wybranych",
    musicKey: "Tonacja",
  },

  songbooksTree: {
    searchPlaceholder: "Szukaj we wszystkich śpiewnikach...",
    noSongbooks:
      "Nie pobrano żadnego śpiewnika — wybierz je w Ustawieniach.",
    resultsCount: (count) => `Wyniki: ${count}`,
  },

  bibleBrowser: {
    loading: "Wczytywanie Biblii...",
    failed: "Nie udało się wczytać Biblii",
    unavailable: (name) => `${name} (niepobrana)`,
    searchPlaceholder: "Szukaj wersetów...",
    loadOrGoLive:
      "Kliknij, aby otworzyć; kliknij dwukrotnie, aby wysłać na wyjścia",
  },

  own: {
    tab: "Własne",
    newItem: "Nowy",
    searchPlaceholder: "Szukaj w urywkach i tekstach",
    clearSearch: "Wyczyść wyszukiwanie",
    empty: "Nic tu jeszcze nie ma. Kliknij Nowy, aby dodać urywek kazania albo tekst.",
    count: (n) => `Pozycje: ${n}`,
    kindExcerpt: "Urywek kazania",
    kindText: "Tekst",
    slideCount: (n) =>
      `${n} ${
        n === 1
          ? "slajd"
          : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)
            ? "slajdy"
            : "slajdów"
      }`,
    countOf: (n, total) => `${n} z ${total}`,
    untitled: "Bez tytułu",
    edit: "Edytuj",
    newTitle: "Nowy urywek kazania",
    editTitle: "Edycja urywka kazania",
    titleLabel: "Tytuł kazania",
    date: "Data (kod)",
    datePlaceholder: "np. 65-1127E",
    location: "Miejsce",
    paragraph: "Paragraf",
    textPlaceholder: "Tekst…",
    numberedHint:
      "Każdy paragraf jest wyświetlany ze swoim numerem, a w podpisie jest tytuł i data. Pusta linia w paragrafie zaczyna nowy slajd, który ciągnie się dalej jako „N. ...”.",
    addParagraph: "Dodaj paragraf",
    removeParagraph: "Usuń paragraf",
    numberTwice: "Numer paragrafu wpisany dwa razy",
    deleteBold: "Usuń ten urywek.",
    deleteRest: "Zniknie z tego urządzenia i z listy wybranych.",
    confirmDeleteTitle: "Usunąć urywek?",
    confirmDeleteMessage: (title) =>
      `„${title}” zostanie usunięty z tego urządzenia. Nie da się tego cofnąć.`,
    fromSermons: (count) => `Kazania (${count}) — kliknij, aby uzupełnić pola`,
    suggestHint:
      "Zacznij wpisywać tytuł, datę, rok albo miejsce i wybierz kazanie z listy — tytuł, data i miejsce uzupełnią się same. Potem wpisz numer paragrafu, aby wybrać jego tekst z kazania.",
    paragraphFromSermon: (pnum, parts) =>
      parts > 1
        ? `Paragraf ${pnum} kazania — ${parts} części, wybierz jedną albo całość`
        : `Paragraf ${pnum} kazania — kliknij, aby użyć`,
    wholeParagraph: "Cały paragraf",
    deleteOne: "Usuń tę pozycję",
    deleteAll: "Usuń wszystko",
    deleteAllHint: "Usuń wszystkie urywki i teksty",
    confirmDeleteAllTitle: "Usunąć wszystko z Własnych?",
    confirmDeleteAllMessage: (count) =>
      `Wszystkie pozycje (${count}) zostaną usunięte z tego urządzenia i z listy wybranych. Nie da się tego cofnąć.`,
    storedLocally: "Urywki są zapisane tylko na tym urządzeniu.",
  },

  ownText: {
    newTitle: "Nowy tekst",
    editTitle: "Edycja tekstu",
    titleLabel: "Nazwa",
    titlePlaceholder: "Widoczna tylko w bibliotece",
    fontSize: "Rozmiar czcionki",
    smaller: "Mniejsza",
    larger: "Większa",
    bold: "Pogrubienie (Ctrl+B)",
    italic: "Kursywa (Ctrl+I)",
    underline: "Podkreślenie (Ctrl+U)",
    strike: "Przekreślenie",
    bullets: "Lista punktowana",
    numbers: "Lista numerowana",
    alignLeft: "Do lewej",
    alignCenter: "Do środka",
    alignRight: "Do prawej",
    clearFormat: "Wyczyść formatowanie",
    split: "Podziel tutaj",
    splitHint: "Zacznij nowy slajd w miejscu kursora (Ctrl+Enter)",
    slide: (n) => `Slajd ${n}`,
    mergeUp: "Połącz ze slajdem powyżej",
    removeSlide: "Usuń slajd",
    addSlide: "Dodaj slajd",
    textPlaceholder: "Wpisz albo wklej tekst…",
    previewOf: (n, total) => `Slajd ${n} z ${total}`,
    shrunk: (shown) => `Nie mieści się, zmniejszono do ${shown}`,
    deleteBold: "Usuń ten tekst.",
    confirmDeleteTitle: "Usunąć tekst?",
    confirmDeleteMessage: (title) =>
      `„${title}” zostanie usunięty z tego urządzenia. Nie da się tego cofnąć.`,
  },

  graphics: {
    tab: "Grafika",
    searchPlaceholder: "Szukaj folderów",
    clearSearch: "Wyczyść wyszukiwanie",
    empty: "Nie ma jeszcze folderów.",
    loading: "Wczytywanie grafik…",
    loadFailed:
      "Nie udało się wczytać grafik. Na dysku nic się nie zmieniło — uruchom aplikację ponownie.",
    count: (n) => `Foldery: ${n}`,
    countOf: (n, total) => `${n} z ${total}`,
    imageCount: (n, videos = 0) => {
      const photos = n - videos;
      const photoText = `${photos} ${plural(photos, "zdjęcie", "zdjęcia", "zdjęć")}`;
      if (videos === 0) return photoText;
      return photos === 0 ? `${videos} wideo` : `${photoText}, ${videos} wideo`;
    },
    newFolder: "Nowy folder",
    newFolderHint: "Nowy folder — możesz też upuścić tu zdjęcia",
    defaultName: "Zdjęcia",
    untitled: "Bez nazwy",
    openHint: "Kliknij, aby otworzyć; kliknij dwukrotnie, aby pokazać na wyjściach",
    dropToAdd: "Upuść, aby dodać zdjęcia do tego folderu",
    edit: "Edytuj folder",
    deleteFolder: "Usuń folder",
    confirmDeleteTitle: "Usunąć folder?",
    confirmDeleteMessage: (name, count) =>
      `Folder „${name}” razem ze zdjęciami (${count}) zostanie usunięty z tego komputera. Nie da się tego cofnąć.`,
    slideshowEvery: (seconds) => `Pokaz co ${seconds} s`,
    saveFailed: "Nie udało się zapisać grafik na tym komputerze",
    reorderHint: "Przeciągnij, aby zmienić kolejność",
    live: "Teraz na wyjściach",
  },

  graphicsEditor: {
    newTitle: "Nowy folder grafik",
    editTitle: "Edycja folderu grafik",
    saveNew: "Zapisz",
    saveChanges: "Zapisz zmiany",
    nameLabel: "Nazwa folderu",
    transition: "Przejście",
    dissolve: "Przenikanie",
    dip: "Przez czerń",
    blur: "Rozmycie",
    cut: "Brak",
    dissolveHint: "Nowe zdjęcie płynnie przenika stare",
    dipHint: "Stare zdjęcie gaśnie do czerni, potem pojawia się nowe",
    blurHint: "Stare zdjęcie się rozmywa, nowe się wyostrza",
    cutHint: "Zdjęcia zmieniają się od razu",
    seconds: "s",
    autoplay: "Zmieniaj zdjęcia automatycznie co",
    autoplayHint: "Wideo odtwarza się do końca, potem pokaz idzie dalej",
    dropHere: "Upuść zdjęcia lub wideo tutaj",
    or: "albo",
    browse: "Wybierz pliki",
    formats: "JPG, PNG, WebP, GIF, AVIF · wideo: MP4 (H.264), MOV, WebM",
    dropAnywhere: "Upuść, aby dodać zdjęcia lub wideo",
    importing: (left) => `Dodawanie… zostało ${left}`,
    photos: (n) => `Zdjęcia i wideo (${n})`,
    copyingVideo: (name, percent) => `Kopiowanie „${name}”… ${percent}%`,
    framing: "Kadrowanie",
    zoom: "Powiększenie",
    wholePhoto: "Całe zdjęcie",
    fillScreen: "Wypełnij ekran",
    pickToFrame: "Kliknij zdjęcie, aby je wykadrować.",
    removePhoto: "Usuń zdjęcie",
    dragHint: "Kliknij, aby wykadrować; przeciągnij, aby zmienić kolejność",
    photoSize: (width, height) => `${width} × ${height} px`,
    failedUnsupported: (name) => `Nie da się pokazać pliku „${name}”.`,
    failedHeic: (name) =>
      `„${name}” jest w formacie HEIC (iPhone). Zapisz je najpierw jako JPG i dodaj ponownie.`,
    failedTooLarge: (name) => `„${name}” jest za duże (ponad 80 megapikseli).`,
    failedSave: (name) => `Nie udało się zapisać „${name}” na tym komputerze.`,
    failedVideo: (name) =>
      `„${name}” — tego wideo nie da się odtworzyć. Zapisz je jako MP4 (H.264) i dodaj ponownie.`,
    failedNoSpace: (name) => `Na dysku nie ma miejsca na „${name}”.`,
    failedUnavailable: "Zdjęcia można dodawać tylko w aplikacji na komputerze.",
    dismiss: "Zamknij",
    deleteBold: "Usuń ten folder razem ze zdjęciami.",
    confirmDiscardTitle: "Odrzucić zmiany?",
    confirmDiscardMessage:
      "Dodane zdjęcia i zmiany w tym folderze zostaną utracone.",
    discard: "Odrzuć",
  },

  graphicSlides: {
    empty: "Ten folder jest pusty.",
    addPhotos: "Dodaj zdjęcia",
    slideshow: (seconds) => `Pokaz co ${seconds} s`,
    pause: "Wstrzymaj",
    resume: "Wznów",
    paused: "wstrzymany",
    startsWhenLive: "ruszy na wyjściach",
    transition: (name, seconds) => `${name} ${seconds} s`,
    noTransition: "Bez przejścia",
    photo: (n) => `Zdjęcie ${n}`,
    clickHint: "Kliknij, aby pokazać na wyjściach",
    video: "Wideo",
    videoHint: "Na wyjściach spacja odtwarza i zatrzymuje wideo",
  },

  videoTransport: {
    play: "Odtwórz",
    pause: "Pauza",
    space: "spacja",
    seek: "Przewiń wideo",
  },

  messagesBrowser: {
    titlePlaceholder: "Tytuł lub rok...",
    clearTitleSearch: "Wyczyść wyszukiwanie tytułu (Esc)",
    fullTextPlaceholder: "Szukaj w treści kazań...",
    clearFullTextSearch: "Wyczyść wyszukiwanie w treści (Esc)",
    textNotAvailable: "Treść niedostępna",
    inMessages: (count) => ` w kazaniach: ${count}`,
    countOf: (shown, total) => `Kazania: ${shown} z ${total}`,
    count: (total) => `Kazania: ${total}`,
    noTitlesMatch: "Żaden tytuł nie pasuje",
    paragraphShort: "p.",
    titleMatch: "tytuł",
    loadOrGoLive:
      "Kliknij, aby otworzyć; kliknij dwukrotnie, aby wysłać na wyjścia",
  },

  sectionsList: {
    bibleNotDownloaded: (name) => `${name} — nie pobrano`,
    bothBibles: "Obie Biblie",
    bothBiblesHint:
      "Pokaż Gdańską i Warszawską obok siebie, werset przy wersecie. Kliknij werset w dowolnej kolumnie, aby ten przekład trafił na wyjścia.",
    chapterMissing: "Ten przekład nie ma takiego rozdziału",
    backToExcerpt: "Wróć do urywka",
    openSermonAt: (pnum) => `Otwórz kazanie od ${pnum}`,
    openSermonAtHint:
      "Otwiera całe kazanie w Kazaniach z zaznaczonym tym paragrafem — nic nie trafia na wyjścia, dopóki go nie klikniesz",
    skippedParagraphs: (from, to) =>
      from > to
        ? "paragrafy nie po kolei"
        : from === to
          ? `pominięto paragraf ${from}`
          : `pominięto paragrafy ${from}–${to}`,
    pickSomething:
      "Wybierz pieśń, rozdział Biblii albo kazanie, aby zacząć.",
    findInMessage: "Znajdź w tym kazaniu...",
    clearEsc: "Wyczyść (Esc)",
    previousMatch: "Poprzednie trafienie (Shift+Enter)",
    nextMatch: "Następne trafienie (Enter)",
    jumpTop: "Przejdź na początek",
    alreadyTop: "Jesteś już na początku",
    jumpCurrent: "Przejdź do fragmentu, który jest na wyjściu",
    nothingLive: "Nic nie jest jeszcze wyświetlane",
    currentVisible: "Ten fragment jest już widoczny",
    jumpBottom: "Przejdź na koniec",
    alreadyBottom: "Jesteś już na końcu",
  },

  songChunks: {
    parts: (count) => `${count} części`,
  },

  monitorPicker: {
    stopToChange: "Wyłącz wyjście, aby zmienić monitor",
    choose: "Wybierz monitor",
    waiting: "Odłączony",
    waitingHint: (name) =>
      `Ekran „${name}” jest odłączony. Obraz wróci sam, gdy go podłączysz.`,
    noOtherMonitor: "Nie wykryto drugiego monitora.",
    connectProjector: "Podłącz projektor albo drugi ekran.",
    start: "Włącz",
    stop: "Wyłącz",
  },

  exactSearch: {
    on: "Dokładna fraza: włączona — szuka wpisanych słów tylko obok siebie",
    off: "Dokładna fraza: wyłączona — szuka wszystkich słów w dowolnym miejscu",
  },

  appUpdate: {
    title: "Aktualizacje aplikacji",
    hint: "Nowe wersje pobierają się w tle i instalują po zamknięciu aplikacji albo od razu przyciskiem.",
    check: "Sprawdź aktualizacje",
    checking: "Sprawdzanie…",
    latest: "Masz najnowszą wersję.",
    downloading: (version, percent) =>
      `Pobieranie wersji ${version}… ${percent}\u00A0%`,
    ready: (version) => `Wersja ${version} jest gotowa do instalacji.`,
    install: (version) => `Uruchom ponownie i zaktualizuj do ${version}`,
    installHint: "Zamyka aplikację, instaluje nową wersję i otwiera ją ponownie",
    failed: "Nie udało się sprawdzić aktualizacji:",
    unsupported: "Aktualizacje działają tylko w zainstalowanej aplikacji.",
  },

  shortcuts: {
    button: "Skróty",
    title: "Skróty klawiszowe",
    space: "Spacja",
    nextPart: "Następna część fragmentu",
    prevPart: "Poprzednia część",
    nextSection: "Następny fragment (w kazaniu następny akapit)",
    prevSection: "Poprzedni fragment (w kazaniu poprzedni akapit)",
    blackout: "Czarny ekran wł. / wył.",
    openGuide: "Pokaż ponownie przewodnik",
    note: "Skróty działają, gdy kursor nie jest w polu tekstowym. W wyszukiwarce Enter przechodzi do następnego wyniku, a Esc ją czyści.",
  },

  guide: {
    skip: "Pomiń",
    back: "Wstecz",
    next: "Dalej",
    done: "Zacznij korzystać",
    welcomeTitle: "Witaj w Assembly Presenter",
    welcomeText:
      "Aplikacja wyświetla pieśni, wersety biblijne i kazania na ekranie. Okno ma trzy części, używane od lewej do prawej:",
    paneLibrary: "Biblioteka",
    paneLibraryText: "Znajdź pieśń, rozdział Biblii albo kazanie i kliknij.",
    paneSections: "Fragmenty",
    paneSectionsText: "Kliknij zwrotkę albo refren, aby pokazać ją na ekranie.",
    paneOutputs: "Wyjścia",
    paneOutputsText: "Podgląd dokładnie tego, co pokazuje ekran i stream.",
    screenTitle: "Ekran albo projektor",
    screenText:
      "Wyjście 1 wyświetla się na pełnym ekranie drugiego monitora, telewizora albo projektora. Wybierz go tutaj i włącz; później zmienisz to nad podglądem po prawej.",
    screenWindowsHint:
      "Nie widzisz projektora? W Windows naciśnij Win + P, wybierz „Rozszerz” i otwórz listę ponownie.",
    streamTitle: "Stream (opcjonalnie)",
    streamText:
      "Wyjście 2 może wysyłać tekst jako pasek dolny do transmisji na żywo. Pomiń, jeśli nie streamujesz.",
    streamNone: "Nie streamuję",
    streamNoneText: "Używane jest tylko Wyjście 1. Wyjście 2 włączysz później w Ustawieniach → Wyjścia.",
    streamIp: "Program do streamingu przez sieć",
    streamIpText:
      "Wyjście 2 działa jako adres internetowy z przezroczystym tłem. Naciśnij Start w jego podglądzie i dodaj adres jako źródło przeglądarki (web) w dowolnym programie do streamingu albo miksowania obrazu, np. vMix albo OBS.",
    streamHdmi: "Drugi monitor albo mikser wideo (HDMI)",
    streamHdmiText: "Wyjście 2 wyświetla się na pełnym ekranie innego monitora albo karty przechwytującej.",
    controlTitle: "Sterowanie slajdami",
    controlText:
      "Podczas nabożeństwa wszystkim sterujesz z klawiatury, o ile kursor nie jest w polu tekstowym:",
    keysSections: "Następna / poprzednia zwrotka albo refren",
    controlMore:
      "Wszystkie skróty są pod „Skróty” na górnym pasku. Slajdami może sterować też telefon: Ustawienia → Aplikacja → Sterowanie z telefonu.",
  },

  remote: {
    section: "zwrotka",
    verse: "werset",
    paragraph: "akapit",
    slide: "slajd",
    title: "Sterowanie z telefonu",
    hint: "Otwórz ten adres na telefonie w tej samej sieci. Przesuwa wyjścia dokładnie tak samo jak klawiatura.",
    waiting: "Nic nie jest otwarte — wybierz coś w bibliotece na komputerze.",
    disconnected: "Rozłączono",
    reconnecting: "Łączenie…",
    live: "NA ŻYWO",
    ready: "GOTOWE",
    backToLive: "Wróć na żywo",
    blackout: "Czarne",
    tabLive: "Na żywo",
    tabLibrary: "Biblioteka",
    searchIn: (group) => `Szukaj w: ${group}`,
    building: "Buduję indeks…",
    nothing: "Nic nie znaleziono",
    show: "Pokaż",
    staged: "GOTOWE — naciśnij Pokaż, aby dać to na ekran",
    back: "Wstecz",
    exact: "Dokładna fraza",
    connected: (count) =>
      count === 1 ? "1 telefon połączony" : `Telefony połączone: ${count}`,
  },

  podium: {
    title: "Pilot dla mówcy",
    hint: "Laptop z przodu z Assembly Presenterem w trybie mówcy pokazuje slajdy i pozwala mówcy je przesuwać: w galerii, w PowerPoincie albo w tym, co jest właśnie na ekranie.",
    enable: "Zezwól na pilota dla mówcy",
    permissions: "Czym mówca może sterować",
    permissionLabels: {
      gallery: "Galeria",
      powerpoint: "PowerPoint",
      song: "Pieśni",
      bible: "Biblia",
      message: "Kazania",
      text: "Własne teksty",
      jump: "Przejście do slajdu przez dotknięcie",
      draw: "Rysowanie",
    },
    powerpointUnavailable: "PowerPointem można sterować tylko w systemie Windows.",
    devices: "Sparowane laptopy",
    noDevices:
      "Żaden laptop nie jest jeszcze sparowany. Na laptopie z przodu otwórz Assembly Presentera, przełącz go na pilota dla mówcy i potwierdź tutaj.",
    connected: "połączony",
    notConnected: "niepołączony",
    remove: "Usuń",
    removeTitle: "Usunąć ten laptop?",
    removeConfirm: (name) =>
      `„${name}” nie będzie już sterować slajdami, dopóki nie zostanie ponownie sparowany.`,
    serverError: (error) => `Nie udało się uruchomić: ${error}`,
    speakerConnected: (count) =>
      count === 1
        ? "Pilot dla mówcy połączony"
        : `Połączone piloty dla mówcy: ${count}`,
    thisComputer: "Ten komputer jako pilot dla mówcy",
    thisComputerHint:
      "Zamienia ten komputer w pilota z przodu: uruchamia się razem z komputerem, wypełnia cały ekran i pokazuje tylko slajdy z przyciskami ◀ ▶.",
    become: "Użyj tego komputera jako pilota dla mówcy",
    becomeTitle: "Przełączyć na pilota dla mówcy?",
    becomeConfirm:
      "Assembly Presenter uruchomi się ponownie jako pilot dla mówcy. Aby wrócić, przytrzymaj chwilę logo w lewym górnym rogu.",
    pairTitle: "Sparować pilota dla mówcy?",
    pairMessage: (name) =>
      `„${name}” chce przesuwać slajdy z przodu. Zezwolić? To pytanie pojawi się tylko raz.`,
    allow: "Zezwól",
    deny: "Odmów",
    searching: "Szukam komputera z tyłu…",
    found: "Wybierz komputer z tyłu",
    noneFound:
      "Nie znaleziono jeszcze komputera. Na komputerze z tyłu musi działać Assembly Presenter z włączonym pilotem dla mówcy (Ustawienia → Aplikacja), w tej samej sieci.",
    manual: "Albo wpisz jego adres",
    manualPlaceholder: "np. 192.168.1.20",
    connect: "Połącz",
    waitingApproval: (name) => `Potwierdź na „${name}”…`,
    waitingApprovalHint: "Na komputerze z tyłu pojawiło się pytanie.",
    pairErrors: {
      unreachable:
        "Nie można połączyć się z komputerem. Oba komputery muszą być w tej samej sieci, a w systemie Windows zapora musi zezwalać na Assembly Presentera.",
      refused: "Komputer z tyłu odmówił.",
      busy: "Komputer z tyłu odpowiada właśnie innemu laptopowi. Spróbuj ponownie.",
      timeout: "Nikt nie potwierdził na czas.",
      cancelled: "Anulowano.",
      address: "To nie jest prawidłowy adres.",
      offline: "Ten laptop nie jest podłączony do żadnej sieci.",
      notRunning:
        "Ten komputer jest włączony, ale Assembly Presenter nie przyjmuje pilota. Uruchom go tam i zezwól na pilota dla mówcy (Ustawienia → Aplikacja).",
      disabled:
        "Pilot dla mówcy jest wyłączony na tamtym komputerze. Włącz go tam: Ustawienia → Aplikacja.",
      blocked:
        "macOS blokuje połączenie: Ustawienia systemowe → Prywatność i ochrona → Sieć lokalna → włącz Assembly Presenter.",
      server: "Tamten komputer odpowiedział błędem. Zaktualizuj Assembly Presentera na obu komputerach.",
    },
    connecting: (name) => `Łączenie z ${name}…`,
    lost: "Utracono połączenie, łączę ponownie…",
    revoked: "Ten laptop został usunięty na komputerze z tyłu.",
    pairAgain: "Sparuj ponownie",
    retrying: "Ponawiam próbę…",
    reasons: {
      offline: {
        title: () => "Ten laptop nie jest podłączony do żadnej sieci.",
        hints: (name) => [`Podłącz go do tej samej sieci Wi-Fi lub kabla co „${name}”.`],
      },
      notRunning: {
        title: (name) =>
          `„${name}” jest włączony, ale Assembly Presenter nie przyjmuje pilota.`,
        hints: () => [
          "Uruchom Assembly Presentera na tamtym komputerze.",
          "Następnie zezwól tam na pilota dla mówcy: Ustawienia → Aplikacja.",
        ],
      },
      disabled: {
        title: (name) => `Pilot dla mówcy jest wyłączony na „${name}”.`,
        hints: () => [
          "Włącz go tam: Ustawienia → Aplikacja → Zezwól na pilota dla mówcy.",
          "Jeśli brakuje tego ustawienia, zaktualizuj Assembly Presentera na tamtym komputerze.",
        ],
      },
      unreachable: {
        title: (name, address) => `„${name}” nie odpowiada (${address}).`,
        hints: () => [
          "Sprawdź, czy jest włączony i czy działa na nim Assembly Presenter.",
          "Oba komputery muszą być w tej samej sieci (Wi-Fi lub kabel).",
          "Na komputerze z Windows zapora musi zezwalać na Assembly Presentera.",
        ],
      },
      blocked: {
        title: (name, address) => `Nie można połączyć się z „${name}” (${address}).`,
        hints: () => [
          "macOS może to blokować: Ustawienia systemowe → Prywatność i ochrona → Sieć lokalna → włącz Assembly Presenter, a potem uruchom go ponownie.",
          "Sprawdź, czy drugi komputer jest włączony i w tej samej sieci.",
        ],
      },
      notFound: {
        title: (name) => `Nie znaleziono „${name}” w tej sieci.`,
        hints: () => [
          "Sprawdź, czy jest włączony i czy działa na nim Assembly Presenter z włączonym pilotem dla mówcy.",
          "Oba komputery muszą być w tej samej sieci (Wi-Fi lub kabel).",
        ],
      },
      server: {
        title: (name) => `„${name}” odpowiedział błędem.`,
        hints: () => ["Zaktualizuj Assembly Presentera na obu komputerach do najnowszej wersji."],
      },
    },
    nothing: "Nic nie jest na ekranie",
    blackout: "Ekran jest wygaszony",
    locked: "Tym steruje obsługa",
    ended: "Koniec prezentacji",
    preparing: "Przygotowuję podgląd…",
    animation: (n, total) => `animacja ${n}/${total}`,
    draw: {
      enter: "Rysuj",
      leave: "Slajdy",
      title: "Rysowanie",
      onScreen: "Na ekranie",
      offScreen: "Rysunku nie ma na ekranie",
      hint: "Rysuj palcem. Dwoma palcami przesuwasz i przybliżasz.",
      full: "Rysunek jest za duży. Wyczyść go, aby rysować dalej.",
      colors: "Kolor",
      colorNames: {
        black: "Czarny",
        red: "Czerwony",
        orange: "Pomarańczowy",
        yellow: "Żółty",
        green: "Zielony",
        blue: "Niebieski",
        purple: "Fioletowy",
      },
      widths: "Grubość",
      widthNames: ["Cienka linia", "Średnia linia", "Gruba linia"],
      eraser: "Gumka",
      undo: "Cofnij",
      clear: "Wyczyść wszystko",
      zoomOut: "Oddal",
      zoomIn: "Przybliż",
      showAll: "Pokaż całość",
    },
    video: {
      play: "Odtwórz",
      pause: "Zatrzymaj",
      again: "Od początku",
      playing: "Wideo jest odtwarzane",
      paused: "Wideo zatrzymane",
      ended: "Koniec wideo",
    },
    sources: {
      none: "",
      gallery: "Galeria",
      powerpoint: "PowerPoint",
      song: "Pieśń",
      bible: "Biblia",
      message: "Kazanie",
      text: "Tekst",
    },
    menu: "Menu",
    changeComputer: "Sparuj z innym komputerem",
    changeTitle: "Sparować z innym komputerem?",
    changeConfirm:
      "Ten laptop zapomni komputer z tyłu i poszuka go ponownie.",
    exitMode: "Wyłącz tryb pilota dla mówcy",
    exitTitle: "Wyłączyć tryb pilota dla mówcy?",
    exitConfirm: "Assembly Presenter uruchomi się ponownie jako zwykła aplikacja.",
    installUpdate: (version) => `Zainstaluj aktualizację ${version}`,
    close: "Zamknij",
    holdHint: "Przytrzymaj chwilę",
    enterFullscreen: "Pełny ekran (F11)",
    leaveFullscreen: "Wróć do okna (F11)",
    lockSetting: "Zablokuj pilota z przodu (czarny ekran)",
    lockHint:
      "Laptop z przodu pokaże czarny ekran i na nic nie zareaguje, dopóki go nie odblokujesz.",
    lockFront: "Zablokuj pilota",
    unlockFront: "Odblokuj pilota dla mówcy",
    frontLocked: "Pilot zablokowany",
    previous: "Poprzedni",
    next: "Następny",
  },

  outputPreview: {
    boxModePadding: "Według tekstu",
    boxModePaddingHint:
      "Tło dopasowuje się do tekstu, z marginesem dookoła",
    boxModeFixed: "Stałe",
    boxModeFixedHint:
      "Tło ma zawsze ten sam rozmiar, niezależnie od ilości tekstu",
    left: "Lewo",
    centre: "Środek",
    right: "Prawo",
    top: "Góra",
    bottom: "Dół",
    fitOn:
      "Podgląd jest powiększony, żeby dało się go odczytać — na wyjściu nic się nie zmienia",
    fitOff: "Podgląd wygląda dokładnie tak jak wyjście",
    delayBadge: (seconds) => `+${seconds} s`,
    delayBadgeHint: (seconds) =>
      `To wyjście jest opóźnione o ${seconds} s — podgląd pokazuje na bieżąco`,
    delayBadgeHintMirrored: (seconds) =>
      `To wyjście jest opóźnione o ${seconds} s — i ten podgląd też`,
    fit: "Powiększ",
    oneToOne: "1:1",
    openSettings: (name) => `Ustawienia wyjścia „${name}”`,
    netStart: "Uruchom",
    netStop: "Zatrzymaj",
    groupLive: (label) => `${label} — właśnie to jest na wyjściu`,
    fade: "Przejście",
    textSize: "Rozmiar tekstu",
    textSizeHint:
      "Wielkość, do której tekst dąży — nie jest sztywna: gdy się nie mieści w kadrze, jest zmniejszany, a gdy zostaje miejsce, powiększany najwyżej o 20%.",
    labelSize: "Rozmiar podpisów",
    labelSizeHint:
      "Dokładna wielkość wszystkich podpisów tego wyjścia — nagłówka i stopki pieśni, odnośnika i nazwy Biblii, tytułu kazania. Nigdy nie jest dopasowywana do kadru i jest wspólna dla Pieśni, Biblii i Kazań.",
    tightLabels: "Podpisy blisko tekstu",
    tightLabelsHint:
      "Trzyma odnośnik i nazwę tuż przy tekście, zamiast przy krawędziach kadru",
    labelDivider: "Linia przy nazwie",
    labelDividerHint:
      "Rysuje linię między tekstem a nazwą księgi lub kazania, po tej stronie, po której ta nazwa stoi",
    scale: "Wielkość",
    anchorX: "Wyrównanie X",
    anchorY: "Wyrównanie Y",
    offsetX: "Lewo / prawo",
    offsetY: "Góra / dół",
    background: "Tło pod tekstem",
    ipOnlyTitle: "Tylko przez IP — HDMI nie przenosi przezroczystości",
    ipOnlyBody:
      "HDMI przesyła pełny obraz bez kanału alfa, więc tło nie może być półprzezroczyste — Twoje wideo nigdy by przez nie nie prześwitywało. Zamiast rysować pełną plamę, tło jest pomijane, a jego suwaki są tutaj ukryte. Wielkość i położenie ustawione wyżej nadal działają. Przełącz to wyjście na IP, aby z nich korzystać.",
    ipOnlyLuma:
      "Kadr jest czarny — usuń go kluczem luma w programie do streamingu.",
    horizontal: "W poziomie",
    vertical: "W pionie",
    paddingX: "Margines X",
    paddingY: "Margines Y",
    width: "Szerokość",
    height: "Wysokość",
    radius: "Zaokrąglenie",
    darkness: "Przyciemnienie",
    softEdges: "Miękkie krawędzie",
    addressPlaceholder: "Uruchom, aby poznać adres",
    copyHint:
      "Kopiuj — wklej jako źródło przeglądarki w programie do streamingu",
    adapter: "Karta sieciowa:",
    couldNotStart: (error) => `Nie udało się uruchomić: ${error}`,
    noNetworkAddress:
      "Nie znaleziono adresu sieciowego — ten komputer nie jest w sieci lokalnej.",
    portBusy: (port) =>
      `Port ${port} jest zajęty przez inny program, więc to wyjście się nie uruchomiło. Zamknij ten program (albo drugą kopię Assembly Presenter) i naciśnij Start ponownie — adres się nie zmieni.`,
    stableAddressHint:
      "Port się nie zmienia. Adres IP może się zmienić po restarcie routera — jeśli program do streamingu działa na tym komputerze, użyj localhost; na innym komputerze spróbuj nazwy komputera (hostname), która się nie zmienia.",
    browserSourceHint:
      "Dodaj ten adres jako źródło przeglądarki w programie do streamingu. Oba komputery muszą być w tej samej sieci, a zapora musi przepuszczać połączenia przychodzące.",
    dragHint:
      "Przeciągnij, aby przesunąć — przyciąga do środka i do położenia domyślnego; kliknij dwukrotnie, aby zresetować",
  },

  settings: {
    title: "Ustawienia",
    tabApp: "Aplikacja",
    admin: "Administracja",
    backToSettings: "Powrót do ustawień",

    confirmWipeTitle: "Usunąć pobrane dane?",
    confirmWipeMessage:
      "Śpiewniki, Biblie i kazania znikną z tego urządzenia, a aplikacja uruchomi się ponownie. Twoje własne pieśni i token pozostaną. To, co wybierzesz ponownie, pobierze się z chmury.",
    confirmWipeButton: "Usuń",
    confirmSignOutTitle: "Zapomnieć token?",
    confirmSignOutMessage:
      "Aplikacja uruchomi się ponownie i znów poprosi o token. Pobrane dane i Twoje własne pieśni zostaną na dysku.",
    confirmSignOutButton: "Zapomnij",

    outputs: "Wyjścia",
    outputsHint:
      "Naraz mogą działać dwa wyjścia. Każde idzie albo na ekran przez HDMI, albo pod adres internetowy przez IP, i pokazuje albo cały kadr, albo pasek dolny. Wielkość, położenie i przejście ustawiasz osobno dla Pieśni, Biblii i Kazań — w podglądzie po prawej.",
    keepOneOutputOn: "Przynajmniej jedno wyjście musi zostać włączone",
    turnOutputOff: "Wyłącz to wyjście",
    turnOutputOn: "Włącz to wyjście",
    on: "Wł.",
    off: "Wył.",
    sentBy: "Przez",
    shows: "Widok",
    hdmiHint: "Okno na drugim ekranie",
    ipHint:
      "Adres internetowy, który inne komputery otwierają jako źródło przeglądarki",
    fullscreenHint: "Wypełnia cały kadr — główna projekcja",
    lowerThirdsHint: "Pasek z tekstem — do nałożenia na obraz w streamingu",
    hdmiNoAlphaBefore: "Wielkość i położenie działają normalnie, ale ",
    hdmiNoAlphaBold: "HDMI nie przenosi przezroczystości",
    hdmiNoAlphaAfter:
      " — nie ma kanału alfa, więc tło pod tekstem nigdy nie przepuściłoby Twojego wideo. Suwaki tła są tutaj ukryte, a tło nie jest rysowane. Przełącz na IP, aby z nich korzystać.",
    delay: "Opóźnienie",
    delayUnit: "s",
    delayOff: "brak",
    delayPreview: "Opóźnij też podgląd",
    delayPreviewHint:
      "Wyłączone — podgląd pokazuje wszystko od razu, więc widzisz, że kliknięcie zadziałało, zanim dojdzie na wyjście. Włączone — podgląd wygląda dokładnie tak jak wyjście.",
    drawingOutput: "Osobne wyjście tylko z rysunkiem mówcy (vMix, OBS)",
    drawingOutputHint: "Pokazuje rysunek na całej powierzchni, niezależnie od tego, co jest na ekranie. Dodaj adres jako źródło Web Browser 1920×1080.",
    graphicsOutput: "Pokazuj grafikę",
    graphicsOutputHint:
      "Zdjęcia z zakładki Grafika, zawsze na czarnym tle. Przy pasku z tekstem zdjęcie zakryłoby cały kadr, dlatego tam jest domyślnie wyłączone.",
    delayHint:
      "Przytrzymuje to wyjście o zadany czas — każda zmiana dociera na nie później, w tej samej kolejności, w jakiej ją zrobiłeś. Przydatne, gdy stream albo projektor jest opóźniony względem sali. Zostaw 0, żeby nic nie opóźniać. Ustawiane osobno dla każdego wyjścia, drugie zostaje bez zmian.",

    lowerThirdsNote:
      "Przezroczysta nakładka z przyciemnionym tłem pod tekstem. Wielkość i położenie ustawiasz osobno dla Pieśni / Biblii / Kazań w podglądzie.",
    fullscreenNote:
      "Wypełnia cały kadr. Rozmiar tekstu i przejście ustawiasz osobno dla Pieśni / Biblii / Kazań w podglądzie.",

    whatGoesOnOutputs: "Co trafia na każde wyjście",
    whatGoesOnOutputsHint:
      "Ile tekstu pokazuje każde wyjście i jakie podpisy wyświetla.",
    groupHint:
      "Całość = cały fragment naraz, Maks. linii = równy podział na części po najwyżej tyle linii, najkrótsza część na początku, Ręczny podział = podział ustawiony ręcznie w edytorze pieśni.",
    displayInPreview: (group) =>
      `Rozmiar tekstu, położenie i przejście dla: ${group} ustawiasz w podglądzie każdego wyjścia po prawej.`,
    groupWhole: "Całość",
    groupSaved: "Ręczny podział",
    groupMaxLines: "Maks. linii",
    oneLanguage: "1 język",
    twoLanguages: "2 języki",
    maxLinesPerLanguageHint:
      "Limit dla 2 języków działa, gdy to wyjście pokazuje drugi język, a fragment go ma. Liczy linie każdego języka, więc 2 oznacza dwie linie i dwie linie tłumaczenia.",
    songbookPickerHint:
      "Wybierz śpiewnik, którego dotyczą ustawienia poniżej.",
    songParts: "Dziel pieśni na krótkie części",
    songPartsHint:
      "Włączone — długa zwrotka lub refren dzieli się na krótsze części, według ustawień każdego wyjścia poniżej. Wyłączone — każda pieśń leci całymi fragmentami: zwrotka, refren, zwrotka… a spacja lub strzałka przechodzi do następnego fragmentu. Dotyczy wszystkich śpiewników na tym komputerze.",
    songPartsOff: "Krótkie części są wyłączone, więc pieśni pokazują całe fragmenty.",
    sharedForAll: "Te same ustawienia dla wszystkich śpiewników",
    sharedForAllHint:
      "Włączone — wszystko poniżej dotyczy wszystkich śpiewników, a włączenie kopiuje wybrany śpiewnik do pozostałych. Wyłączone — każdy śpiewnik ma własne ustawienia.",

    chromeSongHeader: "Nazwa fragmentu (lewy górny róg)",
    chromeSongFooter: "Podpis pieśni (na dole)",
    chromeBibleHeader: "Odnośnik",
    chromeBibleFooter: "Nazwa Biblii",
    chromeMessageHeader: "Tytuł na górze",
    chromeMessageFooter: "Tytuł na dole",
    chromeSequence: "Kolejność zwrotek (prawy górny róg)",
    chromeSecondary: "Drugi język",
    chromeSwapLabels: "Zamień górę z dołem",
    chromeSwapLabelsHint:
      "Nazwa Biblii trafia na górę, a odnośnik na dół",

    downloadedContent: "Pobrane materiały",
    nowDownloaded: (summary) =>
      `Pobrane: ${summary}. Tylko te materiały są aktualizowane.`,
    nothingDownloaded:
      "Nic jeszcze nie pobrano, więc biblioteka po lewej jest pusta.",
    chooseWhatToDownload: "Wybierz, co pobrać",
    deleteDownloadedData: "Usuń pobrane dane",

    access: "Dostęp",
    signedInAs: (name, isAdmin) =>
      `Zalogowano jako ${name}${
        isAdmin ? " (administrator)" : ""
      }. Token działa na dowolnej liczbie urządzeń.`,
    notSignedIn: "Nie zalogowano.",
    forgetToken: "Zapomnij token na tym urządzeniu",

    appearance: "Wygląd",
    themeDark: "Ciemny",
    themeLight: "Jasny",
    themeSystem: "Jak w systemie",
    language: "Język",

    songFooter: "Podpis pieśni na wyjściu pełnoekranowym",
    songFooterHint: "Które elementy podpisu pojawiają się pod tekstem pieśni.",
    footerNumber: "Numer",
    footerTitle: "Tytuł",
    footerKey: "Tonacja",

    sequenceMarks: "Postęp kolejności (prawy górny róg)",
    sequenceMarksHint:
      "Jak kolejność zwrotek pokazuje, gdzie jesteście. Zapisywane na tym komputerze, wspólne dla wszystkich śpiewników.",
    sequenceMarkCurrent: "Podświetl śpiewaną część",
    sequenceMarkSung: "Wyszarz części już zaśpiewane",
    divider: "Linia między językami",
    dividerHint:
      "Grubość linii rozdzielającej oba języki oraz ramki wokół etykiety tłumaczenia. Wspólna dla wszystkich śpiewników i wyjść.",

    translationLabel: "Etykieta tłumaczenia",
    translationLabelHint:
      "Napis w ramce na linii nad tłumaczeniem. Zostaw puste, aby rozpoznać go z treści tłumaczenia. Pojedyncza pieśń może to zmienić w edytorze.",
    translationLabelAuto: (fallback) => `automatycznie (${fallback})`,

    backup: "Kopia zapasowa",
    backupHint:
      "Zapisz kopię danych do wybranego folderu (np. Pobrane albo Pulpit). Rób to od czasu do czasu, żeby nic nie przepadło.",
    exportAll: "Zapisz wszystko",
    exporting: "Zapisywanie…",
    exported: (files, path) =>
      `Zapisano plików: ${files} w folderze ${path}`,
    exportFailed: "Nie udało się zapisać kopii.",

    cloudData: "Dane w chmurze",
    localVersion: "Wersja na tym urządzeniu:",
    cloudVersion: "Wersja w chmurze:",
    updateAvailable:
      "W chmurze są nowsze dane. Kliknij poniżej, aby je pobrać.",
    updateNow: "Aktualizuj teraz",
    forceResyncHint:
      "Pobierz wybrane materiały jeszcze raz, pomijając sprawdzanie, co już jest na dysku",
    syncing: "Pobieranie…",
    forceResync: "Pobierz wszystko od nowa",
    dataUpdated: "Dane zaktualizowane.",
    syncFailed: "Pobieranie nie powiodło się",
    upToDate: "Wszystko aktualne",

    writeToken: "Token zapisu",
    writeTokenHint:
      "Token pozwalający zapisywać zmiany w pieśniach do wspólnej bazy w chmurze. Bez niego zmiany zostają tylko na tym urządzeniu. Token otrzymasz od administratora.",
    tokenSaved: "•••••••••• (zapisany)",
    tokenPlaceholder: "Wklej swój token",
    tokenSavedMsg: "Zapisano.",
    tokenSaveFailed: "Nie udało się zapisać.",
    tokenCleared: "Usunięto.",
    status: "Stan:",
    writeEnabled: "Zapis włączony — zmiany trafiają do chmury",
    readOnly: "Tylko do odczytu — zmiany zostają na tym urządzeniu",

    about:
      "— aplikacja do wyświetlania pieśni, wersetów biblijnych i kazań. Dwa niezależne wyjścia, każde jako projekcja pełnoekranowa albo pasek dolny do streamingu. Dane są przechowywane w chmurze i zapisywane na tym urządzeniu do pracy bez internetu. © 2026 Josh",
  },

  admin: {
    loadOrgsFailed: "Nie udało się wczytać listy organizacji.",
    createOrgFailed: "Nie udało się utworzyć organizacji.",
    rotateTokenFailed: "Nie udało się wydać nowego tokenu.",
    patchOrgFailed: "Nie udało się zmienić organizacji.",
    catalogPublished:
      "Opublikowano. Wszyscy zobaczą to przy następnym uruchomieniu.",
    catalogFailed: "Nie udało się zaktualizować katalogu.",
    notValidJson: (file) => `${file} nie jest poprawnym plikiem JSON.`,
    noSongsArray: (file) =>
      `${file} nie zawiera listy „songs” — czy to na pewno ten plik?`,
    damagedSongs: (file, count, names) =>
      `Nie zaimportowano ${file}, uszkodzone pieśni (${count}): ${names}.`,
    imported: (count, book) =>
      `Zaimportowano pieśni: ${count} do śpiewnika ${book} i wysłano do chmury.`,
    importedLocalOnly: (count) =>
      `Zapisano pieśni: ${count} na tym urządzeniu, ale wysyłka do chmury nie powiodła się.`,
    importFailed: "Import nie powiódł się.",

    organizations: "Organizacje",
    organizationsHint:
      "Każda organizacja dostaje jeden token, działający na dowolnej liczbie urządzeń. Unieważnienie tokenu zablokuje je wszystkie przy następnym sprawdzeniu.",
    newOrgPlaceholder: "Nazwa nowej organizacji",
    create: "Utwórz",
    copyTokenNow: "Skopiuj ten token teraz — nie zobaczysz go ponownie.",
    tokenSavedAck: "Zapisałem",
    noOrgs: "Nie ma jeszcze żadnej organizacji.",
    roleAdmin: "administrator",
    revoked: "unieważniony",
    newTokenHint: "Wydaj nowy token — stary przestanie działać",
    newToken: "Nowy token",
    restore: "Przywróć",
    revoke: "Unieważnij",

    offered: "Udostępnione do pobrania",
    offeredHint:
      "Z czego użytkownicy mogą wybierać przy uruchomieniu aplikacji.",
    publish: "Opublikuj wybór",

    importSongbook: "Import śpiewnika z pliku JSON",
    importSongbookHint:
      "Zastępuje cały wybrany śpiewnik plikiem przysłanym przez organizację i wysyła go do chmury.",
  },

  contentPicker: {
    nothingPublished: "Nic jeszcze nie opublikowano.",
    allSermons: "Wszystkie kazania",
    allSermonsCount: (count) => `Wszystkie kazania (${count})`,
    sizeHint: (mb) =>
      `Około ${mb} MB — pobierane w całości, nie pojedynczo.`,
    songCount: (name, count) => `${name} (${count})`,
    emptyHint:
      "Bez żadnego wyboru nadal możesz pisać własne pieśni; biblioteka pozostanie ukryta.",
    changeLaterHint: "Możesz to później zmienić w Ustawieniach.",
    skip: "Pomiń",
    continueWithoutData: "Dalej bez danych",
    download: "Pobierz",
    modalTitle: "Pobrane materiały",
    modalHint:
      "Odznaczenie czegoś nie usuwa tego z dysku — po prostu przestaje być aktualizowane.",
    firstRunTitle: "Co pobrać?",
    firstRunHint:
      "Pobierane i aktualizowane jest tylko to, co tutaj zaznaczysz.",
  },

  tokenGate: {
    intro:
      "Wpisz token dostępu swojego zboru. Otrzymasz go od administratora; działa na dowolnej liczbie urządzeń.",
    placeholder: "Token dostępu",
    offline:
      "Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.",
    invalid: "Ten token jest nieprawidłowy. Poproś administratora o nowy.",
    checking: "Sprawdzanie...",
    continue: "Dalej",
  },

  editor: {
    editTitle: "Edycja pieśni",
    newTitle: "Nowa pieśń",
    updateAndMove: "Zapisz i przenieś",
    update: "Zapisz zmiany",
    save: "Zapisz",

    songbook: "Śpiewnik",
    number: "Numer",
    key: "Tonacja",
    moveNoticeBefore: "Po zapisaniu pieśń zostanie przeniesiona ze śpiewnika ",
    moveNoticeMiddle: " do ",
    moveNoticeAfter: ".",
    songName: "Tytuł pieśni",
    songNamePlaceholder: "Tytuł…",
    sequence: "Kolejność zwrotek",

    translationLabel: "Etykieta tłumaczenia",
    translationLabelHint: (detected) =>
      `Napis w ramce na linii nad tłumaczeniem. Zostaw puste, aby użyć ustawienia śpiewnika albo etykiety „${detected}” rozpoznanej z tekstu.`,

    sectionNumberHint: "Numer fragmentu — tylko cyfry",
    removeSecondLanguage: "Usuń drugi język z tego fragmentu",
    addSecondLanguage: "Dodaj drugi język do tego fragmentu",
    secondLanguage: "Drugi język",
    removeSection: "Usuń fragment",
    duplicateSection:
      "Powiel ten fragment poniżej — przeciągnij kopię tam, gdzie fragment się powtarza",
    dragSectionHint: "Przeciągnij ten pasek, aby przenieść fragment",
    insertSection: "Wstaw fragment w tym miejscu",

    textColumn: "Tekst",
    slideCount: (output, count) =>
      `${output}: ${count} ${
        count === 1
          ? "slajd"
          : [2, 3, 4].includes(count % 10) && ![12, 13, 14].includes(count % 100)
            ? "slajdy"
            : "slajdów"
      }`,
    lyricsPlaceholder: "Tekst…",
    splitDone: (count) =>
      `Wklejony tekst rozdzielono na ${count} ${
        count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 10 || count % 100 >= 20)
          ? "sekcje"
          : "sekcji"
      } według nagłówków i pustych linii.`,
    splitUndo: "Cofnij",
    splitHide: "Ukryj",
    splitIntoSections: "Rozdziel na sekcje",
    splitIntoSectionsHint:
      "Rozdziel ten tekst na sekcje według nagłówków typu „Zwrotka 1”, „Ref:”, „Ch1” albo pustych linii",
    enterTwiceHint:
      "Naciśnij Enter dwa razy, aby dodać nowy fragment poniżej",
    secondLanguagePlaceholder: "Drugi język…",
    translationOnly: "Drugi język to tylko tłumaczenie",
    translationOnlyHint: (label) =>
      `Kursywa i ramka „${label}” na linii rozdzielającej. Zostaw wyłączone, jeśli drugi język też jest śpiewany.`,

    slidesColumn: "Ręczny podział",
    manualSplit: "Podziel ręcznie",
    manualSplitHint:
      "Sam wybierz, które linie idą razem. Tylko dla wyjść ustawionych na „Ręczny podział” w Ustawieniach.",
    hideManualSplit: "Ukryj ręczny podział",
    manualSplitInfo:
      "Używany tylko przez wyjścia ustawione na „Ręczny podział”. Zmiana slajdu oznacza fragment jako zmieniony i zachowuje Twój podział.",
    editedBadge: "zmieniony",
    regenerateHint: "Odrzuć ręczne zmiany i podziel tekst od nowa",
    regenerate: "Podziel od nowa",
    addSlide: "Dodaj slajd",
    slidesHint: "Slajdy pojawią się tutaj, gdy zaczniesz pisać po lewej.",
    removeSlide: "Usuń slajd",
    addSection: "Dodaj fragment",

    deleteBold: "Usuń tę pieśń.",
    deleteRest: "Tej operacji nie da się cofnąć.",
    confirmDeleteTitle: "Usunąć tę pieśń?",
    confirmDeleteMessage: (title, everywhere) =>
      `Pieśń „${title}” zostanie trwale usunięta ze śpiewnika${
        everywhere ? " u wszystkich" : " na tym urządzeniu"
      }.`,
  },
};
