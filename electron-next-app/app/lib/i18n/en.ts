import type { PodiumLinkReason } from "../podium";

interface ReasonText {
  title: (name: string, address: string) => string;
  hints: (name: string) => string[];
}

const reasons: Record<PodiumLinkReason, ReasonText> = {
  offline: {
    title: () => "This laptop is not connected to any network.",
    hints: (name) => [`Connect it to the same Wi-Fi or cable as “${name}”.`],
  },
  notRunning: {
    title: (name) =>
      `“${name}” is on, but Assembly Presenter is not accepting the controller.`,
    hints: () => [
      "Start Assembly Presenter on that computer.",
      "Then allow the speaker controller there: Settings → App.",
    ],
  },
  disabled: {
    title: (name) => `The speaker controller is turned off on “${name}”.`,
    hints: () => [
      "Turn it on there: Settings → App → Allow a speaker controller.",
      "If the setting is missing, update Assembly Presenter on that computer.",
    ],
  },
  unreachable: {
    title: (name, address) => `“${name}” does not answer (${address}).`,
    hints: () => [
      "Check that it is switched on and Assembly Presenter is running.",
      "Both computers must be on the same network (Wi-Fi or cable).",
      "On a Windows computer the firewall must allow Assembly Presenter.",
    ],
  },
  blocked: {
    title: (name, address) => `“${name}” cannot be reached (${address}).`,
    hints: () => [
      "macOS may be blocking it: System Settings → Privacy & Security → Local Network → turn on Assembly Presenter, then start it again.",
      "Check that the other computer is on and on the same network.",
    ],
  },
  notFound: {
    title: (name) => `“${name}” was not found on this network.`,
    hints: () => [
      "Check that it is switched on and Assembly Presenter is running with the speaker controller allowed.",
      "Both computers must be on the same network (Wi-Fi or cable).",
    ],
  },
  server: {
    title: (name) => `“${name}” answered with an error.`,
    hints: () => ["Update Assembly Presenter on both computers to the latest version."],
  },
};

export const en = {
  common: {
    cancel: "Cancel",
    save: "Save",
    saving: "Saving...",
    delete: "Delete",
    confirm: "Confirm",
    clear: "Clear",
    copy: "Copy",
    copied: "Copied",
    loading: "Loading...",
    noResults: "No results",
    results: (count: number, more: boolean) =>
      `Results: ${count}${more ? "+" : ""}`,
    showingFirst: (count: number) => `(showing first ${count} results)`,
    clearSearch: "Clear search (Esc)",
    settings: "Settings",
    songs: "Songs",
    bibles: "Bibles",
    bible: "Bible",
    messages: "Messages",
    hide: "Hide",
    sermons: "Sermons",
    sermonsLower: "sermons",
    songbooks: "Songbooks",
    mySongs: "My Songs",
  },

  sectionTypes: {
    verse: "Verse",
    chorus: "Chorus",
    bridge: "Bridge",
    ending: "Ending",
  },

  displayGroups: {
    songs: "Songs",
    bible: "Bible",
    messages: "Sermons",
  },

  outputModes: {
    fullscreen: "Fullscreen",
    lowerThirds: "Lower thirds",
  },

  boot: {
    tagline: "Songs · Bible · Sermons",
    starting: "Starting…",
    connecting: "Connecting...",
    checkingForData: "Checking for data...",
    downloadingData: (file: string) => `Downloading data — ${file}`,
    cannotLoadData: "Cannot load data",
    connectAndRestart: "Connect to internet and restart the app.",
    bootstrapFailed: "Failed to bootstrap data.",
    noCloudNoCache:
      "Cloud unavailable and no local cache. Connect to internet and restart.",
    tokenExpired:
      "The token is no longer valid. Ask the administrator for a new one.",
    localDataMode: "Local data mode",
  },

  dataSync: {
    stale: (names: string) =>
      `Couldn't update ${names}. Using the copy saved on this computer.`,
    missing: (names: string) =>
      `Couldn't download ${names}. Not available for now.`,
    retry: "The app will try again on the next start.",
    retryLater: "Try again later.",
  },

  crash: {
    appTitle: "Something went wrong",
    appDetail:
      "The projector keeps showing the last picture until you continue. Your songs, lists and settings are safe; just open the song again.",
    appAction: "Continue",
    panelTitle: "This part could not be shown",
    panelDetail: "The rest of the app keeps working.",
    panelAction: "Try again",
  },

  lostScreen: {
    disconnected: (name: string) => `The screen “${name}” was disconnected.`,
    comesBack:
      "Connect it again and the picture returns on its own. To use another screen, click “Stop” and choose it from the list.",
  },

  damagedSongs: {
    skipped: (names: string, more: number) =>
      `Damaged songs were skipped: ${names}${more > 0 ? ` and ${more} more` : ""}.`,
    kept: "All other songs work. The damaged ones were not deleted.",
  },

  offers: {
    newContentAvailable: "New content available:",
    download: "Download",
    notNow: "Not now",
  },

  preview: {
    toggleVisibility: (name: string) =>
      `Show or hide the ${name} preview`,
  },

  live: {
    panel: "Suggestions",
    panelHint: "Show or hide suggestions from what the speaker says",
    listen: "Listen",
    stop: "Stop",
    input: "Audio input",
    defaultInput: "Default input",
    clear: "Clear suggestions",
    states: {
      idle: "Not listening",
      starting: "Starting…",
      connecting: "Connecting…",
      listening: "Listening",
      reconnecting: "Reconnecting…",
      stopped: "Stopped",
      error: "Something went wrong",
    },
    micDenied: "The system blocks the microphone — allow it in the system settings or pick a recording",
    loadingSermons: "Loading sermons…",
    waiting: "Waiting for the speaker…",
    toLatest: "Back to the latest words",
    offlineTitle: "No internet, suggestions don't work",
    offlineHint:
      "Connect this computer to Wi-Fi or a network. This message goes away by itself once the internet is back.",
    empty:
      "Verses and sermon quotes the speaker mentions appear here. Click one to open it in the middle panel.",
    via: {
      reference: "Reference",
      context: "In this chapter",
      quote: "Quote",
      meaning: "Similar meaning",
    },
    fromFile: "Analyse a recording instead of the audio input",
    removeFile: "Back to the audio input",
    startAt: "Start at",
    monitor: "Monitor",
    monitorHint: "Play the recording aloud while it is analysed (off by default)",
    openHint: "Open in the middle panel to see the matching part",
    heard: "Heard",
    paragraph: (pnum: number) => `¶ ${pnum}`,
  },

  saveStatus: {
    savingToCloud: "Saving to cloud...",
    savingShort: "Saving…",
    syncedToCloud: "Synced to cloud",
    saved: "Saved",
    localOnlyHint:
      "No write token — saved only on this device. Open Settings to add a token.",
    localOnly: "Local only",
    cloudFailedHint:
      "Cloud sync failed — check internet or your write token",
    cloudFailed: "Cloud failed",
  },

  songSave: {
    publishedAdminOnly:
      "Published songbooks can only be changed by the administrator.",
    cannotMoveOutOfPublished:
      "Songs cannot be moved out of a published songbook — only the administrator can change it.",
    copiedButRemoveFailed:
      "Copied to My Songs, but removing from the old songbook failed — song is now in both.",
    movedToMySongs: "Moved to My Songs",
    movedLocallyCloudFailed:
      "Moved locally, but cloud sync failed — others still see it in the old songbook.",
    movedToMySongsLocal: "Moved to My Songs (this device only)",
    saveFailed: "Save failed — nothing was changed.",
    saveRefused:
      "Save was refused — nothing was changed. Check the data and try again.",
    changedElsewhere:
      "This song was changed on another computer in the meantime.",
    saveConflict:
      "Nothing was overwritten. Save again to replace that version, or close the editor and open the song again to see it.",
    deleteConflict:
      "The song was not deleted. Delete it again if it should really go.",
    notSaved: "Not saved",
    movedTo: (book: string) => `Moved to ${book}`,
    movedToCloudFailed: (book: string) =>
      `Moved to ${book} locally, but cloud sync failed.`,
    movedToLocalOnly: (book: string) => `Moved to ${book} (this device only)`,
    addedButRemoveFailed: (book: string) =>
      `Added to ${book}, but removing from the old songbook failed — song is now in both.`,
    savedLocallyCloudFailed: "Saved locally, but cloud sync failed.",
    deleteFailed: "Delete failed — the song was kept.",
    songDeleted: "Song deleted",
    deletedLocallyCloudFailed: "Deleted locally, but cloud sync failed.",
    deletedThisDeviceOnly: "Deleted on this device only",
  },

  drawing: {
    title: "Speaker's drawing",
    speakerDraws: "The speaker is drawing. The colours and tools below change on their laptop right away.",
    speakerOnSlides: "The speaker has the slides now.",
    prepare: "Turn on drawing for the speaker",
    backToSlides: "Return the speaker to slides",
    show: "Show on the screen",
    hide: "Hide from the screen",
    turnedOff: "The speaker controller is turned off.",
    notConnected: "The speaker's laptop is not connected.",
    locked: "The speaker controller is locked. Unlock it in the top bar.",
    notAllowed: "Drawing is turned off in the speaker controller permissions.",
    oldVersion: "Update Assembly Presenter on the speaker's laptop to control the drawing from here.",
    openSettings: "Open settings",
    scrollX: "Move left or right",
    scrollY: "Move up or down",
  },
  actionBar: {
    drawing: "Drawing",
    openDrawing: "Show the speaker's drawing and tools",
    closeDrawing: "Close the drawing",
    removeFromSelected: "Remove from the selected list",
    addToSelected: "Add to the selected list",
    editCurrentSong: "Edit current song",
    editCurrentGraphics: "Edit the open graphics folder",
    addNewSong: "Add new song",
    previousPart: "Previous part (↑)",
    nextPart: "Next part (↓/Space)",
    showText: "Show text (X)",
    hideText: "Hide text (X)",
  },

  selectionHeader: {
    fallbackTitle: "Sections",
    restore: "Put back what you just unselected",
    nothingToRestore: "Nothing to put back",
    unselectHint: "Unselect — clears this list and both outputs",
    nothingSelected: "Nothing is selected",
    unselect: "Unselect",
  },

  selectedPanel: {
    confirmClearTitle: "Clear the selected list?",
    confirmClearMessage: (count: number, folders: number) =>
      folders > 0
        ? `All entries (${count}) and folders (${folders}) will be removed from the list. Nothing is deleted from the songbooks, the Bible or the sermons.`
        : `All ${count} entries will be removed from the list. Nothing is deleted from the songbooks, the Bible or the sermons.`,
    clearAll: "Clear all",
    clearAllHint: "Clear all selected",
    mySongsCount: (count: number) => `My Songs (${count})`,
    selected: "Selected",
    reorderHint: "Drag an entry to change the order",
    openOrGoLive: "Click to open, double-click to show it live",
    removeFromSelection: "Remove from selection",
    empty: "Nothing selected yet",
    newFolder: "New folder",
    newFolderHint: "Create a folder in the selected list",
    folderHint:
      "Click to open. Double-click to rename, right-click for more. New entries go into the open folder",
    looseTab: "No folder",
    looseHint:
      "Entries outside folders. New entries go here when no folder is open",
    emptyFolder: "This folder is empty. New entries will go here",
    pickFolder: "Pick a folder above",
    renameFolder: "Rename folder",
    deleteFolder: "Delete folder",
    duplicateFolder: "Duplicate",
    copyName: (name: string) => `${name} (copy)`,
    confirmDeleteFolderTitle: "Delete the folder?",
    confirmDeleteFolderMessage: (name: string, count: number) =>
      `The folder “${name}” and its entries (${count}) will be removed from the list. Nothing is deleted from the songbooks, the Bible or the sermons.`,
    dropOutOfFolder: "Drop here to take it out of the folder",
    liveInFolder: "Something from this folder is on the output",
    activeInFolder: "Something from this folder is open",
  },

  documentImport: {
    button: "Import",
    buttonHint:
      "Import a Word document (.docx): Bible passages, sermon quotes and songs from it go into a new folder",
    dropHint: "Drop the Word document here to import it",
    title: "Import from a document",
    reading: "Reading the document…",
    readingSlow:
      "The first import loads the Bible and the sermons, it can take a few seconds",
    folderName: "Folder name",
    notesSkipped: (count: number) => `Notes skipped: ${count}`,
    selectAll: "Select all",
    nothingFound:
      "Nothing from the Bible, the sermons or the songbooks was found in this document.",
    statusOptional: "from the notes",
    statusUnsure: "check the songbook",
    statusJoined: "joined with the one above",
    statusDuplicate: "repeated",
    statusMissingQuote: "not found in the sermons",
    statusMissingSong: "not in the songbooks",
    statusMissingBible: "not found in the Bible",
    add: (count: number) => `Add ${count} to Selected`,
    errorNotDocx: "Only Word documents (.docx) can be imported.",
    errorLegacy:
      "This document is in the old Word format (.doc) or protected by a password. Open it in Word and save it as .docx without a password.",
    errorUnreadable: "The document could not be read. It may be damaged.",
    errorTooLarge: "The document is too large to import.",
    errorNoLibrary:
      "Bibles and sermons are not downloaded yet. Wait for the data to load and try again.",
    errorDesktopOnly: "Importing documents works only in the desktop app.",
    errorFailed: "The document could not be analysed.",
  },

  songRow: {
    editSong: "Edit song",
    alreadySelected: "Already selected",
    addToSelection: "Add to selection",
    musicKey: "Key",
  },

  songbooksTree: {
    searchPlaceholder: "Search all songbooks...",
    noSongbooks: "No songbooks downloaded — pick some in Settings.",
    resultsCount: (count: number) => `Results: ${count}`,
  },

  bibleBrowser: {
    loading: "Loading Bibles...",
    failed: "Failed to load Bibles",
    unavailable: (name: string) => `${name} (unavailable)`,
    searchPlaceholder: "Search verses...",
    loadOrGoLive: "Click to load, double-click to send to the outputs",
  },

  own: {
    tab: "Own",
    newItem: "New",
    searchPlaceholder: "Search excerpts and texts",
    clearSearch: "Clear search",
    empty: "Nothing here yet. Click New to add a sermon excerpt or a text.",
    count: (n: number) => `${n} ${n === 1 ? "item" : "items"}`,
    kindExcerpt: "Sermon excerpt",
    kindText: "Text",
    slideCount: (n: number) => `${n} ${n === 1 ? "slide" : "slides"}`,
    countOf: (n: number, total: number) => `${n} of ${total}`,
    untitled: "Untitled",
    edit: "Edit",
    newTitle: "New sermon excerpt",
    editTitle: "Edit sermon excerpt",
    titleLabel: "Sermon title",
    date: "Date code",
    datePlaceholder: "e.g. 65-1127E",
    location: "Place",
    paragraph: "Paragraph",
    textPlaceholder: "Text…",
    numberedHint:
      "Each paragraph is shown with its number, the caption is the title and date. An empty line inside a paragraph starts a new slide that carries on as “N. ...”.",
    addParagraph: "Add paragraph",
    removeParagraph: "Remove paragraph",
    numberTwice: "Paragraph number is written twice",
    deleteBold: "Delete this excerpt.",
    deleteRest: "It is removed from this device and from Selected.",
    confirmDeleteTitle: "Delete the excerpt?",
    confirmDeleteMessage: (title: string) =>
      `“${title}” is removed from this device. This cannot be undone.`,
    fromSermons: (count: number) =>
      `Sermons (${count}) — click one to fill in the fields`,
    suggestHint:
      "Start typing the title, date, year or place and pick a sermon from the list — the title, date and place fill in by themselves. Then type a paragraph number to pick its text from the sermon.",
    paragraphFromSermon: (pnum: number, parts: number) =>
      parts > 1
        ? `Paragraph ${pnum} of the sermon — ${parts} parts, pick one or the whole`
        : `Paragraph ${pnum} of the sermon — click to use it`,
    wholeParagraph: "Whole paragraph",
    deleteOne: "Delete this item",
    deleteAll: "Delete all",
    deleteAllHint: "Delete every excerpt and text",
    confirmDeleteAllTitle: "Delete everything in Own?",
    confirmDeleteAllMessage: (count: number) =>
      `All ${count} items are removed from this device and from Selected. This cannot be undone.`,
    storedLocally: "Excerpts are kept on this device only.",
  },

  ownText: {
    newTitle: "New text",
    editTitle: "Edit text",
    titleLabel: "Name",
    titlePlaceholder: "Shown in the library only",
    fontSize: "Font size",
    smaller: "Smaller",
    larger: "Larger",
    bold: "Bold (Ctrl+B)",
    italic: "Italic (Ctrl+I)",
    underline: "Underline (Ctrl+U)",
    strike: "Strikethrough",
    bullets: "Bulleted list",
    numbers: "Numbered list",
    alignLeft: "Align left",
    alignCenter: "Center",
    alignRight: "Align right",
    clearFormat: "Clear formatting",
    split: "Split here",
    splitHint: "Start a new slide at the cursor (Ctrl+Enter)",
    slide: (n: number) => `Slide ${n}`,
    mergeUp: "Join with the slide above",
    removeSlide: "Remove slide",
    addSlide: "Add slide",
    textPlaceholder: "Type or paste text…",
    previewOf: (n: number, total: number) => `Slide ${n} of ${total}`,
    shrunk: (shown: number) => `Does not fit, shrunk to ${shown}`,
    deleteBold: "Delete this text.",
    confirmDeleteTitle: "Delete the text?",
    confirmDeleteMessage: (title: string) =>
      `“${title}” is removed from this device. This cannot be undone.`,
  },

  graphics: {
    tab: "Graphics",
    searchPlaceholder: "Search folders",
    clearSearch: "Clear search",
    empty: "No folders yet.",
    loading: "Loading graphics…",
    loadFailed:
      "The graphics could not be loaded. Nothing on disk was changed — restart the app.",
    count: (n: number) => `Folders: ${n}`,
    countOf: (n: number, total: number) => `${n} of ${total}`,
    imageCount: (n: number, videos = 0) => {
      const photos = n - videos;
      const photoText = `${photos} ${photos === 1 ? "photo" : "photos"}`;
      const videoText = `${videos} ${videos === 1 ? "video" : "videos"}`;
      if (videos === 0) return photoText;
      return photos === 0 ? videoText : `${photoText}, ${videoText}`;
    },
    newFolder: "New folder",
    newFolderHint: "New folder — you can also drop photos here",
    defaultName: "Photos",
    untitled: "Untitled",
    openHint: "Click to open, double-click to show it on the outputs",
    dropToAdd: "Drop to add the photos to this folder",
    edit: "Edit folder",
    deleteFolder: "Delete folder",
    confirmDeleteTitle: "Delete the folder?",
    confirmDeleteMessage: (name: string, count: number) =>
      `“${name}” and its photos (${count}) are removed from this computer. This cannot be undone.`,
    slideshowEvery: (seconds: string) => `Slideshow every ${seconds} s`,
    saveFailed: "The graphics could not be saved on this computer",
    reorderHint: "Drag to change the order",
    live: "On the outputs now",
  },

  graphicsEditor: {
    newTitle: "New graphics folder",
    editTitle: "Edit graphics folder",
    saveNew: "Save",
    saveChanges: "Save changes",
    nameLabel: "Folder name",
    transition: "Transition",
    dissolve: "Dissolve",
    dip: "Through black",
    blur: "Blur",
    cut: "None",
    dissolveHint: "The new photo blends in over the old one",
    dipHint: "The old photo fades to black, then the new one appears",
    blurHint: "The old photo blurs away, the new one comes into focus",
    cutHint: "Photos change at once",
    seconds: "s",
    autoplay: "Change photos automatically every",
    autoplayHint: "A video plays to its end before the slideshow moves on",
    dropHere: "Drop photos or videos here",
    or: "or",
    browse: "Choose files",
    formats: "JPG, PNG, WebP, GIF, AVIF · video: MP4 (H.264), MOV, WebM",
    dropAnywhere: "Drop to add photos or videos",
    importing: (left: number) => `Adding… ${left} left`,
    photos: (n: number) => `Photos and videos (${n})`,
    copyingVideo: (name: string, percent: number) =>
      `Copying “${name}”… ${percent}%`,
    framing: "Framing",
    zoom: "Zoom",
    wholePhoto: "Whole photo",
    fillScreen: "Fill the screen",
    pickToFrame: "Click a photo to frame it.",
    removePhoto: "Remove photo",
    dragHint: "Click to frame, drag to change the order",
    photoSize: (width: number, height: number) => `${width} × ${height} px`,
    failedUnsupported: (name: string) => `“${name}” cannot be shown.`,
    failedHeic: (name: string) =>
      `“${name}” is HEIC (iPhone). Save it as JPG first, then add it again.`,
    failedTooLarge: (name: string) =>
      `“${name}” is too large (over 80 megapixels).`,
    failedSave: (name: string) =>
      `“${name}” could not be saved on this computer.`,
    failedVideo: (name: string) =>
      `“${name}” cannot be played. Save it as MP4 (H.264) and add it again.`,
    failedNoSpace: (name: string) =>
      `There is not enough disk space for “${name}”.`,
    failedUnavailable: "Photos can only be added in the desktop app.",
    dismiss: "Dismiss",
    deleteBold: "Delete this folder and its photos.",
    confirmDiscardTitle: "Discard the changes?",
    confirmDiscardMessage:
      "The photos you added and the changes you made in this folder will be lost.",
    discard: "Discard",
  },

  graphicSlides: {
    empty: "This folder is empty.",
    addPhotos: "Add photos",
    slideshow: (seconds: string) => `Slideshow every ${seconds} s`,
    pause: "Pause",
    resume: "Resume",
    paused: "paused",
    startsWhenLive: "starts on the outputs",
    transition: (name: string, seconds: string) => `${name} ${seconds} s`,
    noTransition: "No transition",
    photo: (n: number) => `Photo ${n}`,
    clickHint: "Click to show on the outputs",
    video: "Video",
    videoHint: "On the outputs, Space plays and pauses the video",
  },

  videoTransport: {
    play: "Play",
    pause: "Pause",
    space: "Space",
    seek: "Seek in the video",
  },

  messagesBrowser: {
    titlePlaceholder: "Title or year...",
    clearTitleSearch: "Clear title search (Esc)",
    fullTextPlaceholder: "Search full text...",
    clearFullTextSearch: "Clear full-text search (Esc)",
    textNotAvailable: "Text not available",
    inMessages: (count: number) => ` in ${count} messages`,
    countOf: (shown: number, total: number) =>
      `Messages: ${shown} of ${total}`,
    count: (total: number) => `Messages: ${total}`,
    noTitlesMatch: "No titles match",
    paragraphShort: "p.",
    titleMatch: "title",
    loadOrGoLive: "Click to load, double-click to send to the outputs",
  },

  sectionsList: {
    bibleNotDownloaded: (name: string) => `${name} — not downloaded`,
    bothBibles: "Both Bibles",
    bothBiblesHint:
      "Show the Gdańska and the Warszawska side by side, verse by verse. Click a verse in either column to put that translation on the outputs.",
    chapterMissing: "This translation has no such chapter",
    backToExcerpt: "Back to the excerpt",
    openSermonAt: (pnum: number) => `Open the sermon at ${pnum}`,
    openSermonAtHint:
      "Opens the whole sermon in Sermons with this paragraph picked — nothing goes to the outputs until you click it",
    skippedParagraphs: (from: number, to: number) =>
      from > to
        ? "paragraphs out of order"
        : from === to
          ? `paragraph ${from} skipped`
          : `paragraphs ${from}–${to} skipped`,
    pickSomething: "Pick a song, Bible chapter or message to begin.",
    findInMessage: "Find in this message...",
    clearEsc: "Clear (Esc)",
    previousMatch: "Previous match (Shift+Enter)",
    nextMatch: "Next match (Enter)",
    jumpTop: "Jump to the top",
    alreadyTop: "Already at the top",
    jumpCurrent: "Jump to the current chunk",
    nothingLive: "Nothing is live yet",
    currentVisible: "The current chunk is already visible",
    jumpBottom: "Jump to the bottom",
    alreadyBottom: "Already at the bottom",
  },

  songChunks: {
    parts: (count: number) => `${count} parts`,
  },

  monitorPicker: {
    stopToChange: "Stop the output to change monitor",
    choose: "Choose monitor",
    waiting: "Disconnected",
    waitingHint: (name: string) =>
      `The screen “${name}” is disconnected. The picture returns on its own once it is connected again.`,
    noOtherMonitor: "No other monitor connected.",
    connectProjector: "Connect a projector or a second screen.",
    start: "Start",
    stop: "Stop",
  },

  exactSearch: {
    on: "Exact phrase: on — finds the typed words only as a whole phrase",
    off: "Exact phrase: off — finds all words anywhere",
  },

  appUpdate: {
    title: "App updates",
    hint: "New versions download in the background and install when you close the app, or right away with the button.",
    check: "Check for updates",
    checking: "Checking…",
    latest: "You have the latest version.",
    downloading: (version: string, percent: number) =>
      `Downloading version ${version}… ${percent}\u00A0%`,
    ready: (version: string) => `Version ${version} is ready to install.`,
    install: (version: string) => `Restart and update to ${version}`,
    installHint: "Closes the app, installs the new version and opens it again",
    failed: "Update check failed:",
    unsupported: "Updates work only in the installed app.",
  },

  shortcuts: {
    button: "Shortcuts",
    title: "Keyboard shortcuts",
    space: "Space",
    nextPart: "Next part of the section",
    prevPart: "Previous part",
    nextSection: "Next section (in a sermon, next paragraph)",
    prevSection: "Previous section (in a sermon, previous paragraph)",
    blackout: "Black screen on / off",
    openGuide: "Show the welcome guide again",
    note: "Shortcuts work when the cursor is not in a text field. In a search box, Enter jumps to the next match and Esc clears it.",
  },

  guide: {
    skip: "Skip",
    back: "Back",
    next: "Next",
    done: "Start using the app",
    welcomeTitle: "Welcome to Assembly Presenter",
    welcomeText:
      "The app shows songs, Bible verses and sermons on a screen. The window has three parts, used left to right:",
    paneLibrary: "Library",
    paneLibraryText: "Find a song, a Bible chapter or a sermon and click it.",
    paneSections: "Sections",
    paneSectionsText: "Click a verse or a chorus to put it on the screen.",
    paneOutputs: "Outputs",
    paneOutputsText: "A preview of exactly what the screen and the stream show.",
    screenTitle: "Screen or projector",
    screenText:
      "Output 1 goes full screen on a second monitor, a TV or a projector. Pick it here and switch it on; you can change it later above the preview on the right.",
    screenWindowsHint:
      "Don't see the projector? On Windows press Win + P and choose “Extend”, then open the list again.",
    streamTitle: "Stream (optional)",
    streamText:
      "Output 2 can send the lyrics as a lower third to a live stream. Skip this if you don't stream.",
    streamNone: "I don't stream",
    streamNoneText: "Only Output 1 is used. You can turn Output 2 on later in Settings → Outputs.",
    streamIp: "Streaming software over the network",
    streamIpText:
      "Output 2 runs as a web address with a transparent background. Press Start in its preview and add the address as a browser (web) source in any streaming or video mixing program, e.g. vMix or OBS.",
    streamHdmi: "Another monitor or a video mixer (HDMI)",
    streamHdmiText: "Output 2 goes full screen on another monitor or a capture card.",
    controlTitle: "Controlling the slides",
    controlText:
      "During the service you can drive everything from the keyboard, as long as the cursor is not in a text field:",
    keysSections: "Next / previous verse or chorus",
    controlMore:
      "All shortcuts are under “Shortcuts” in the top bar. A phone can control the slides too: Settings → App → Phone control.",
  },

  remote: {
    section: "verse",
    verse: "verse",
    paragraph: "paragraph",
    slide: "slide",
    title: "Phone control",
    hint: "Open this address on a phone on the same network. It moves the outputs exactly like the keyboard does.",
    waiting: "Nothing is open — pick something in the library on the computer.",
    disconnected: "Disconnected",
    reconnecting: "Reconnecting…",
    live: "LIVE",
    ready: "READY",
    backToLive: "Back to live",
    blackout: "Black",
    tabLive: "Live",
    tabLibrary: "Library",
    searchIn: (group: string) => `Search in ${group}`,
    building: "Building the index…",
    nothing: "Nothing found",
    show: "Show",
    staged: "READY — tap Show to put it on the screen",
    back: "Back",
    exact: "Exact phrase",
    connected: (count: number) =>
      count === 1 ? "1 phone connected" : `${count} phones connected`,
  },

  podium: {
    title: "Speaker controller",
    hint: "A laptop at the front with Assembly Presenter in speaker mode shows the slides and lets the speaker move them: in the gallery, in PowerPoint or in whatever is on the screen.",
    enable: "Allow a speaker controller",
    permissions: "What the speaker may control",
    permissionLabels: {
      gallery: "Gallery",
      powerpoint: "PowerPoint",
      song: "Songs",
      bible: "Bible",
      message: "Sermons",
      text: "Own texts",
      jump: "Jump to a slide by tapping it",
      draw: "Drawing",
    },
    powerpointUnavailable: "PowerPoint can only be controlled on Windows.",
    devices: "Paired laptops",
    noDevices:
      "No laptop is paired yet. On the laptop at the front, open Assembly Presenter, switch it to the speaker controller and confirm here.",
    connected: "connected",
    notConnected: "not connected",
    remove: "Remove",
    removeTitle: "Remove this laptop?",
    removeConfirm: (name: string) =>
      `“${name}” will no longer control the slides until it is paired again.`,
    serverError: (error: string) => `Could not start: ${error}`,
    speakerConnected: (count: number) =>
      count === 1
        ? "Speaker controller connected"
        : `${count} speaker controllers connected`,
    thisComputer: "This computer as the speaker controller",
    thisComputerHint:
      "Turns this computer into the controller at the front: it starts with the computer, fills the screen and only shows the slides with ◀ ▶.",
    become: "Use this computer as the speaker controller",
    becomeTitle: "Switch to the speaker controller?",
    becomeConfirm:
      "Assembly Presenter restarts as the speaker controller. To come back, hold the logo in the top left corner for a moment.",
    pairTitle: "Pair the speaker controller?",
    pairMessage: (name: string) =>
      `“${name}” wants to move the slides from the front. Allow it? You are only asked once.`,
    allow: "Allow",
    deny: "Refuse",
    searching: "Looking for the computer at the back…",
    found: "Choose the computer at the back",
    noneFound:
      "No computer found yet. The computer at the back needs Assembly Presenter with the speaker controller allowed (Settings → App), on the same network.",
    manual: "Or type its address",
    manualPlaceholder: "e.g. 192.168.1.20",
    connect: "Connect",
    waitingApproval: (name: string) => `Confirm on “${name}”…`,
    waitingApprovalHint: "A question has appeared on the computer at the back.",
    pairErrors: {
      unreachable:
        "The computer could not be reached. Both computers must be on the same network, and on Windows the firewall must allow Assembly Presenter.",
      refused: "The computer at the back refused.",
      busy: "The computer at the back is answering another laptop. Try again.",
      timeout: "Nobody confirmed in time.",
      cancelled: "Cancelled.",
      address: "That is not a valid address.",
      offline: "This laptop is not connected to any network.",
      notRunning:
        "That computer is on, but Assembly Presenter is not accepting the controller. Start it there and allow the speaker controller (Settings → App).",
      disabled:
        "The speaker controller is turned off on that computer. Turn it on there: Settings → App.",
      blocked:
        "macOS is blocking the connection: System Settings → Privacy & Security → Local Network → turn on Assembly Presenter.",
      server: "That computer answered with an error. Update Assembly Presenter on both computers.",
    },
    connecting: (name: string) => `Connecting to ${name}…`,
    lost: "Connection lost, reconnecting…",
    revoked: "This laptop was removed on the computer at the back.",
    pairAgain: "Pair again",
    retrying: "Trying again…",
    reasons,
    nothing: "Nothing is on the screen",
    blackout: "The screen is black",
    locked: "The operator controls this",
    ended: "End of the presentation",
    preparing: "Preparing previews…",
    animation: (n: number, total: number) => `animation ${n}/${total}`,
    draw: {
      enter: "Draw",
      leave: "Slides",
      title: "Drawing",
      onScreen: "On the screen",
      offScreen: "The drawing is not on the screen",
      hint: "Draw with a finger. Use two fingers to move and zoom.",
      full: "The drawing is too large. Clear it to draw more.",
      colors: "Colour",
      colorNames: {
        black: "Black",
        red: "Red",
        orange: "Orange",
        yellow: "Yellow",
        green: "Green",
        blue: "Blue",
        purple: "Purple",
      },
      widths: "Line width",
      widthNames: ["Thin line", "Medium line", "Thick line"],
      eraser: "Eraser",
      undo: "Undo",
      clear: "Clear everything",
      zoomOut: "Zoom out",
      zoomIn: "Zoom in",
      showAll: "Show everything",
    },
    video: {
      play: "Play",
      pause: "Pause",
      again: "From the start",
      playing: "The video is playing",
      paused: "The video is paused",
      ended: "End of the video",
    },
    sources: {
      none: "",
      gallery: "Gallery",
      powerpoint: "PowerPoint",
      song: "Song",
      bible: "Bible",
      message: "Sermon",
      text: "Text",
    },
    menu: "Menu",
    changeComputer: "Pair with another computer",
    changeTitle: "Pair with another computer?",
    changeConfirm:
      "This laptop forgets the computer at the back and looks for one again.",
    exitMode: "Leave the speaker controller",
    exitTitle: "Leave the speaker controller?",
    exitConfirm: "Assembly Presenter restarts as the normal app.",
    installUpdate: (version: string) => `Install update ${version}`,
    close: "Close",
    holdHint: "Hold for a moment",
    enterFullscreen: "Full screen (F11)",
    leaveFullscreen: "Back to a window (F11)",
    lockSetting: "Lock the controller at the front (black screen)",
    lockHint:
      "The laptop at the front shows a black screen and reacts to nothing until you unlock it.",
    lockFront: "Lock controller",
    unlockFront: "Unlock the speaker controller",
    frontLocked: "Controller locked",
    previous: "Previous",
    next: "Next",
  },

  outputPreview: {
    boxModePadding: "Padding",
    boxModePaddingHint: "Box hugs the text with a margin around it",
    boxModeFixed: "Fixed",
    boxModeFixedHint:
      "Box keeps the same size no matter how much text there is",
    left: "Left",
    centre: "Centre",
    right: "Right",
    top: "Top",
    bottom: "Bottom",
    fitOn:
      "Preview is enlarged to stay readable — the output is unchanged",
    fitOff: "Preview matches the output exactly",
    delayBadge: (seconds: string) => `+${seconds} s`,
    delayBadgeHint: (seconds: string) =>
      `This output runs ${seconds} s behind what you do — the preview is live`,
    delayBadgeHintMirrored: (seconds: string) =>
      `This output runs ${seconds} s behind, and so does this preview`,
    fit: "Fit",
    oneToOne: "1:1",
    openSettings: (name: string) => `${name} settings`,
    netStart: "Start",
    netStop: "Stop",
    groupLive: (label: string) => `${label} — currently on the output`,
    fade: "Fade",
    textSize: "Text size",
    textSizeHint:
      "The size the text aims for, not a fixed one: it is shrunk as far as needed to fit the frame, and grown by up to 20% when there is room to spare.",
    labelSize: "Label size",
    labelSizeHint:
      "The exact size of every label on this output — the header and footer of a song, the reference and the name of the Bible, the title of a sermon. It is never fitted to the frame, and it is shared by Songs, Bible and Sermons.",
    tightLabels: "Labels close to the text",
    tightLabelsHint:
      "Keeps the reference and the name next to the text instead of at the edges of the frame",
    labelDivider: "Line at the name",
    labelDividerHint:
      "Draws a line between the text and the name of the book or the sermon, on whichever side that name sits",
    scale: "Scale",
    anchorX: "Anchor X",
    anchorY: "Anchor Y",
    offsetX: "Left / right",
    offsetY: "Up / down",
    background: "Background behind the text",
    ipOnlyTitle: "IP only — HDMI has no transparency",
    ipOnlyBody:
      "HDMI carries a solid picture with no alpha channel, so the box cannot be see-through — your video would never show through it. It is left undrawn rather than turned into a solid slab, and its controls are hidden here. Size and position above still apply. Switch this output to IP to use them.",
    ipOnlyLuma:
      "The frame is black — key it out with a luma key in your streaming software.",
    horizontal: "Horizontal",
    vertical: "Vertical",
    paddingX: "Padding X",
    paddingY: "Padding Y",
    width: "Width",
    height: "Height",
    radius: "Radius",
    darkness: "Darkness",
    softEdges: "Soft edges",
    addressPlaceholder: "Start to get the address",
    copyHint: "Copy — paste into a browser source in your streaming software",
    adapter: "Adapter:",
    couldNotStart: (error: string) => `Could not start: ${error}`,
    noNetworkAddress:
      "No network address found — this machine is not on a LAN.",
    portBusy: (port: string) =>
      `Port ${port} is taken by another program, so this output did not start. Close that program (or another copy of Assembly Presenter) and press Start again — the address stays the same.`,
    stableAddressHint:
      "The port never changes. The IP address can change when the router restarts — if the streaming program runs on this computer, use localhost; on another computer, try the hostname, which stays the same.",
    browserSourceHint:
      "Add this address as a browser source in your streaming software. Both computers have to be on the same network, and the firewall must allow incoming connections.",
    dragHint:
      "Drag to move — snaps to centre and to the default position, double-click to reset",
  },

  settings: {
    title: "Settings",
    tabApp: "App",
    admin: "Admin",
    backToSettings: "Back to settings",

    confirmWipeTitle: "Delete downloaded data?",
    confirmWipeMessage:
      "Songbooks, Bibles and sermons are removed from this device and the app restarts. Your own songs and the token stay. Anything you pick again gets downloaded from the cloud.",
    confirmWipeButton: "Delete",
    confirmSignOutTitle: "Forget the token?",
    confirmSignOutMessage:
      "The app restarts and asks for a token again. Downloaded data and your own songs stay on the disk.",
    confirmSignOutButton: "Forget",

    outputs: "Outputs",
    outputsHint:
      "Up to two outputs run at once. Each one is sent either to a screen over HDMI or to a web address over IP, and shows either the whole frame or a lower third. Size, position and fade are set separately for Songs, Bible and Sermons from the preview on the right.",
    keepOneOutputOn: "At least one output has to stay on",
    turnOutputOff: "Turn this output off",
    turnOutputOn: "Turn this output on",
    on: "On",
    off: "Off",
    sentBy: "Sent by",
    shows: "Shows",
    hdmiHint: "A window on a second screen",
    ipHint: "A web address other machines open in a browser source",
    fullscreenHint: "Fills the frame — the main projection",
    lowerThirdsHint: "A band of text — for streaming over video",
    hdmiNoAlphaBefore: "Size and position work as usual, but ",
    hdmiNoAlphaBold: "HDMI cannot send transparency",
    hdmiNoAlphaAfter:
      " — it has no alpha channel, so the box behind the text could never let your video show through. Its controls are hidden here, and the box is not drawn. Switch to IP to use them.",
    delay: "Delay",
    delayUnit: "s",
    delayOff: "off",
    delayPreview: "Delay the preview too",
    delayPreviewHint:
      "Off, the panel stays live so you can see a click land straight away while the output catches up. On, the panel matches the output exactly.",
    drawingOutput: "Separate output with only the speaker's drawing (vMix, OBS)",
    drawingOutputHint: "Shows the drawing over the whole picture, whatever is on the screen. Add the address as a 1920×1080 Web Browser source.",
    graphicsOutput: "Show graphics",
    graphicsOutputHint:
      "Photos from the Graphics tab, always on a black background. On lower thirds a photo would cover the whole frame, so it is off there by default.",
    delayHint:
      "Holds this output behind by the set time — every change reaches it that much later, in the order you made it. Useful when a stream or a projector runs behind the room. Leave at 0 for no delay. Set per output, so the other one is unaffected.",

    lowerThirdsNote:
      "Transparent overlay with a shaped, dimmed box behind the text. Size and position are set per Songs / Bible / Sermons in the preview.",
    fullscreenNote:
      "Fills the frame. Text size and fade are set per Songs / Bible / Sermons in the preview.",

    whatGoesOnOutputs: "What goes on each output",
    whatGoesOnOutputsHint:
      "How much text each output shows and which captions it prints.",
    groupHint:
      "Whole = the entire section, Max lines = split evenly into parts of at most N lines, smallest part first, Manual split = the split you set by hand in the song editor.",
    displayInPreview: (group: string) =>
      `Text size, position and fade for ${group} are set in each output's preview on the right.`,
    groupWhole: "Whole",
    groupSaved: "Manual split",
    groupMaxLines: "Max lines",
    oneLanguage: "1 language",
    twoLanguages: "2 languages",
    maxLinesPerLanguageHint:
      "The 2 languages limit is used when this output shows the second language and the section has one. It counts lines of each language, so 2 means two lines plus their two-line translation.",
    songbookPickerHint:
      "Pick the songbook the settings below apply to.",
    songParts: "Split songs into short parts",
    songPartsHint:
      "On, a long verse or chorus is split into shorter parts, as set for each output below. Off, every song plays in whole sections: verse, chorus, verse… and Space or an arrow goes to the next section. Applies to every songbook on this computer.",
    songPartsOff: "Short parts are off, so songs show whole sections.",
    sharedForAll: "Same settings for every songbook",
    sharedForAllHint:
      "On, everything below applies to all songbooks; turning it on copies the picked songbook to the others. Off, each songbook has its own settings.",

    chromeSongHeader: "Section label (top left)",
    chromeSongFooter: "Song caption (bottom)",
    chromeBibleHeader: "Reference",
    chromeBibleFooter: "Bible name",
    chromeMessageHeader: "Title on top",
    chromeMessageFooter: "Title below",
    chromeSequence: "Sequence (top right)",
    chromeSecondary: "Second language",
    chromeSwapLabels: "Swap top and bottom",
    chromeSwapLabelsHint:
      "Puts the Bible name on top and the reference below",

    downloadedContent: "Downloaded content",
    nowDownloaded: (summary: string) =>
      `Now downloaded: ${summary}. Only these are kept up to date.`,
    nothingDownloaded:
      "Nothing is downloaded yet, so the library on the left is empty.",
    chooseWhatToDownload: "Choose what to download",
    deleteDownloadedData: "Delete downloaded data",

    access: "Access",
    signedInAs: (name: string, isAdmin: boolean) =>
      `Signed in as ${name}${
        isAdmin ? " (admin)" : ""
      }. The token works on any number of devices.`,
    notSignedIn: "Not signed in.",
    forgetToken: "Forget token on this device",

    appearance: "Appearance",
    themeDark: "Dark",
    themeLight: "Light",
    themeSystem: "System",
    language: "Language",

    songFooter: "Song footer on the fullscreen output",
    songFooterHint: "Which parts of the caption are printed under the lyrics.",
    footerNumber: "Number",
    footerTitle: "Title",
    footerKey: "Key",

    sequenceMarks: "Sequence progress (top right)",
    sequenceMarksHint:
      "How the sequence of a song marks where you are. Saved on this computer and shared by every songbook.",
    sequenceMarkCurrent: "Highlight the part being sung",
    sequenceMarkSung: "Fade the parts already sung",
    divider: "Divider between languages",
    dividerHint:
      "Thickness of the line between the two languages and of the box around the translation label. Shared by every songbook and every output.",

    translationLabel: "Translation label",
    translationLabelHint:
      "Text of the box printed on the divider above a translation. Leave empty to detect it from the text of the translation. A song can override this in the editor.",
    translationLabelAuto: (fallback: string) => `auto (${fallback})`,

    backup: "Backup",
    backupHint:
      "Export a copy of the data to a folder of your choice (e.g. Downloads or Desktop). Do this from time to time so nothing gets lost.",
    exportAll: "Export all",
    exporting: "Exporting…",
    exported: (files: number, path: string) =>
      `Exported ${files} files to ${path}`,
    exportFailed: "Export failed.",

    cloudData: "Cloud data",
    localVersion: "Local version:",
    cloudVersion: "Cloud version:",
    updateAvailable: "New data available on cloud. Click below to update.",
    updateNow: "Update now",
    forceResyncHint:
      "Re-download the content you have selected, ignoring local hashes",
    syncing: "Syncing…",
    forceResync: "Force re-sync",
    dataUpdated: "Data updated.",
    syncFailed: "Sync failed",
    upToDate: "Up to date",

    writeToken: "Write token",
    writeTokenHint:
      "Token to authorize saving song edits to the shared cloud database. Without a token, edits are saved only locally on this device. Ask the admin for a token.",
    tokenSaved: "•••••••••• (saved)",
    tokenPlaceholder: "Paste your token",
    tokenSavedMsg: "Saved.",
    tokenSaveFailed: "Failed to save.",
    tokenCleared: "Cleared.",
    status: "Status:",
    writeEnabled: "Write access enabled — edits sync to cloud",
    readOnly: "Read-only — edits stay on this device",

    about:
      "— presentation app for songs, Bible verses and sermons. Two independent outputs, each either a full-screen projection or a lower third for streaming. Data is stored in the cloud and cached on this device for offline use. © 2026 Josh",
  },

  admin: {
    loadOrgsFailed: "Could not load organizations.",
    createOrgFailed: "Could not create the organization.",
    rotateTokenFailed: "Could not issue a new token.",
    patchOrgFailed: "Could not change the organization.",
    catalogPublished: "Published. Everyone sees this on their next start.",
    catalogFailed: "Could not update the catalog.",
    notValidJson: (file: string) => `${file} is not valid JSON.`,
    noSongsArray: (file: string) =>
      `${file} has no "songs" array — wrong file?`,
    damagedSongs: (file: string, count: number, names: string) =>
      `${file} was not imported, ${count} damaged: ${names}.`,
    imported: (count: number, book: string) =>
      `Imported ${count} songs into ${book} and uploaded.`,
    importedLocalOnly: (count: number) =>
      `Saved ${count} songs locally, but the upload failed.`,
    importFailed: "Import failed.",

    organizations: "Organizations",
    organizationsHint:
      "Each organization gets one token, usable on any number of devices. Revoking locks every one of them on the next check.",
    newOrgPlaceholder: "New organization name",
    create: "Create",
    copyTokenNow: "Copy this token now — it is never shown again.",
    tokenSavedAck: "I saved it",
    noOrgs: "No organizations yet.",
    roleAdmin: "admin",
    revoked: "revoked",
    newTokenHint: "Issue a new token — the old one stops working",
    newToken: "New token",
    restore: "Restore",
    revoke: "Revoke",

    offered: "Offered for download",
    offeredHint: "What everyone gets to pick from when they start the app.",
    publish: "Publish selection",

    importSongbook: "Import a songbook JSON",
    importSongbookHint:
      "Replaces the whole target songbook with the file an organization sent you, and uploads it.",
  },

  contentPicker: {
    nothingPublished: "Nothing published yet.",
    allSermons: "All sermons",
    allSermonsCount: (count: number) => `All sermons (${count})`,
    sizeHint: (mb: number) =>
      `About ${mb} MB — downloaded as one set, not one by one.`,
    songCount: (name: string, count: number) => `${name} (${count})`,
    emptyHint:
      "With nothing selected you can still write your own songs; the library stays hidden.",
    changeLaterHint: "You can change this later in Settings.",
    skip: "Skip",
    continueWithoutData: "Continue without data",
    download: "Download",
    modalTitle: "Downloaded content",
    modalHint:
      "Unchecking something does not delete what is already on the disk; it stops being kept up to date.",
    firstRunTitle: "What should we download?",
    firstRunHint: "Only what you pick is downloaded and kept up to date.",
  },

  tokenGate: {
    intro:
      "Enter the access token for your congregation. You get it from the administrator and it works on any number of devices.",
    placeholder: "Access token",
    offline: "No connection to the server. Check the internet and try again.",
    invalid: "This token is not valid. Ask the administrator for a new one.",
    checking: "Checking...",
    continue: "Continue",
  },

  editor: {
    editTitle: "Edit song",
    newTitle: "New song",
    updateAndMove: "Update & Move",
    update: "Update",
    save: "Save",

    songbook: "Songbook",
    number: "Number",
    key: "Key",
    moveNoticeBefore: "On save, the song will be moved from ",
    moveNoticeMiddle: " to ",
    moveNoticeAfter: ".",
    songName: "Song name",
    songNamePlaceholder: "Title…",
    sequence: "Sequence",

    translationLabel: "Translation label",
    translationLabelHint: (detected: string) =>
      `Shown in the box on the divider above the translation. Leave empty to use the songbook setting, or „${detected}” detected from the text.`,

    sectionNumberHint: "Section number — digits only",
    removeSecondLanguage: "Remove the second language from this section",
    addSecondLanguage: "Add a second language to this section",
    secondLanguage: "Second language",
    removeSection: "Remove section",
    duplicateSection:
      "Duplicate this section below — drag the copy wherever the section repeats",
    dragSectionHint: "Drag this bar to move the section",
    insertSection: "Insert a section here",

    textColumn: "Text",
    slideCount: (output: string, count: number) =>
      `${output}: ${count} ${count === 1 ? "slide" : "slides"}`,
    lyricsPlaceholder: "Lyrics…",
    splitDone: (count: number) =>
      `Pasted text was split into ${count} sections by its headings and blank lines.`,
    splitUndo: "Undo",
    splitHide: "Hide",
    splitIntoSections: "Split into sections",
    splitIntoSectionsHint:
      "Split this text into sections by headings like “Zwrotka 1”, “Ref:”, “Ch1” or by blank lines",
    enterTwiceHint: "Press Enter twice to add a new section below this one",
    secondLanguagePlaceholder: "Second language…",
    translationOnly: "Second language is a translation only",
    translationOnlyHint: (label: string) =>
      `Italics + a „${label}” box on the divider. Leave off when the second language is also sung.`,

    slidesColumn: "Manual split",
    manualSplit: "Split by hand",
    manualSplitHint:
      "Choose yourself which lines go together. Only for outputs set to “Manual split” in Settings.",
    hideManualSplit: "Hide the manual split",
    manualSplitInfo:
      "Used only by outputs set to “Manual split”. Editing a slide marks the section as edited and keeps your split.",
    editedBadge: "edited",
    regenerateHint: "Discard manual edits and split again",
    regenerate: "Regenerate",
    addSlide: "Add slide",
    slidesHint: "Slides appear here as you type on the left.",
    removeSlide: "Remove slide",
    addSection: "Add Section",

    deleteBold: "Delete this song.",
    deleteRest: "This action is irreversible.",
    confirmDeleteTitle: "Delete this song?",
    confirmDeleteMessage: (title: string, everywhere: boolean) =>
      `"${title}" will be permanently removed from the songbook${
        everywhere ? " for everyone" : " on this device"
      }.`,
  },
};

export type Dict = typeof en;
