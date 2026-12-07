const single = (book, ...aliases) => ({ book, aliases, needsBookWord: false });
const guarded = (book, ...aliases) => ({ book, aliases, needsBookWord: true });
const series = (books, ...aliases) => ({ series: books, aliases });

const p = (...prefixes) => prefixes.map((prefix) => ({ prefix }));
const x = (...words) => words.map((word) => ({ exact: word }));

export const BOOK_ALIASES = [
  guarded(0, p("rodzaj")),
  single(0, p("genesis")),
  series([0, 1, 2, 3, 4], p("mojzeszow")),
  guarded(1, p("wyjsci")),
  single(1, p("exodus")),
  single(2, p("kaplansk")),
  single(2, p("leviticus")),
  guarded(3, p("liczb")),
  single(4, p("powtorzon", "praw")),
  single(4, p("deuteronom")),
  single(5, p("jozue")),
  guarded(6, p("sedziow")),
  single(7, x("rut"), x("ruth")),
  series([8, 9], p("samuel")),
  series([10, 11], p("krolewsk"), p("krolow")),
  series([12, 13], p("kronik")),
  single(14, p("ezdrasz")),
  single(15, p("nehemiasz")),
  single(16, p("ester")),
  single(17, p("hiob")),
  single(18, p("psalm")),
  single(19, p("przyslow"), p("przypowiesc")),
  single(20, p("kaznodziei", "salomon"), p("kohelet"), p("eklezjast")),
  guarded(20, p("kaznodziei")),
  single(21, p("piesn", "nad", "piesn"), p("piesni", "nad", "piesn")),
  single(22, p("izajasz")),
  single(23, p("jeremiasz")),
  single(24, p("tren"), p("lamentacj")),
  single(25, p("ezechiel")),
  single(26, p("daniel")),
  single(27, p("ozeasz")),
  single(28, p("joel")),
  single(29, p("amos")),
  single(30, p("abdiasz")),
  single(31, p("jonasz")),
  single(32, p("micheasz")),
  single(33, p("nahum")),
  single(34, p("habakuk")),
  single(35, p("sofoniasz")),
  single(36, p("aggeusz"), p("ageusz")),
  single(37, p("zachariasz")),
  single(38, p("malachiasz")),
  single(39, p("mateusz")),
  single(40, x("marek"), x("marka"), x("marku")),
  single(41, p("lukasz")),
  series([61, 62, 63], x("jana"), x("jan"), x("janie")),
  single(42, x("jana"), x("jan"), x("janie")),
  single(43, p("dziej", "apostol"), x("dzieje"), x("dziejach"), x("dziejow")),
  single(44, p("rzymian")),
  series([45, 46], p("korynt")),
  single(47, p("galacj"), p("galat")),
  single(48, p("efez")),
  single(49, p("filipi")),
  single(50, p("kolosan"), p("kolosen")),
  series([51, 52], p("tesalonic"), p("tesalonik")),
  series([53, 54], p("tymoteusz")),
  single(55, p("tytus")),
  single(56, p("filemon")),
  single(57, p("hebrajczy"), p("hebrajcz")),
  single(58, p("jakub")),
  series([59, 60], p("piotr")),
  single(64, x("judy"), x("judasa")),
  single(65, p("objawien"), p("apokalips")),
];

export const ORDINAL_FILLERS = new Set([
  "list", "listu", "liscie", "listem", "ksiega", "ksiedze", "ksiegi", "ksiege",
  "ks", "do", "sw", "swietego", "apostola", "pawla", "ewangelia", "ewangelii",
]);

export const BOOK_WORDS = /^(ksieg|ksiedz|ksiag|ks$)/;

export const SINGLE_CHAPTER_BOOKS = new Set([30, 56, 62, 63, 64]);

export const BOOK_COUNT = 66;

export const BOOK_LABELS = [
  "Ks. Rodzaju", "Ks. Wyjścia", "Ks. Kapłańska", "Ks. Liczb", "Ks. Powtórzonego Prawa",
  "Ks. Jozuego", "Ks. Sędziów", "Ks. Rut", "I Ks. Samuela", "II Ks. Samuela",
  "I Ks. Królewska", "II Ks. Królewska", "I Ks. Kronik", "II Ks. Kronik", "Ks. Ezdrasza",
  "Ks. Nehemiasza", "Ks. Estery", "Ks. Hioba", "Psalm", "Ks. Przysłów", "Ks. Kaznodziei",
  "Pieśń nad Pieśniami", "Ks. Izajasza", "Ks. Jeremiasza", "Lamentacje", "Ks. Ezechiela",
  "Ks. Daniela", "Ks. Ozeasza", "Ks. Joela", "Ks. Amosa", "Ks. Abdiasza", "Ks. Jonasza",
  "Ks. Micheasza", "Ks. Nahuma", "Ks. Habakuka", "Ks. Sofoniasza", "Ks. Aggeusza",
  "Ks. Zachariasza", "Ks. Malachiasza", "Ew. Mateusza", "Ew. Marka", "Ew. Łukasza",
  "Ew. Jana", "Dzieje Apostolskie", "List do Rzymian", "I List do Koryntian",
  "II List do Koryntian", "List do Galacjan", "List do Efezjan", "List do Filipian",
  "List do Kolosan", "I List do Tesaloniczan", "II List do Tesaloniczan",
  "I List do Tymoteusza", "II List do Tymoteusza", "List do Tytusa", "List do Filemona",
  "List do Hebrajczyków", "List Jakuba", "I List Piotra", "II List Piotra", "I List Jana",
  "II List Jana", "III List Jana", "List Judy", "Objawienie Jana",
];
