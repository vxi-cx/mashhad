// كتالوج تجريبي مدمج يعمل بدون أي مفاتيح API.
// عند ضبط TMDB_API_KEY تُجلب البيانات الحية من TMDB بدلًا منه في الاستكشاف والبحث.
const SAMPLE = [
  { id: 'dune2', title: 'Dune: Part Two', year: 2024, type: 'movie', rating: 8.2, genres: 'خيال علمي، مغامرة', overview: 'يواصل بول أتريدس رحلته مع الفريمن في أراكيس منتقمًا لعائلته ومواجهًا مصيره.', director: 'Denis Villeneuve', cast: 'Timothée Chalamet, Zendaya, Rebecca Ferguson', runtime: 166 },
  { id: 'oppenheimer', title: 'Oppenheimer', year: 2023, type: 'movie', rating: 8.1, genres: 'دراما، تاريخ', overview: 'قصة روبرت أوبنهايمر وصناعة القنبلة الذرية وثمنها الأخلاقي.', director: 'Christopher Nolan', cast: 'Cillian Murphy, Emily Blunt, Matt Damon', runtime: 180 },
  { id: 'interstellar', title: 'Interstellar', year: 2014, type: 'movie', rating: 8.7, genres: 'خيال علمي، دراما', overview: 'مستكشفون يعبرون ثقبًا دوديًا بحثًا عن موطن جديد للبشرية.', director: 'Christopher Nolan', cast: 'Matthew McConaughey, Anne Hathaway', runtime: 169 },
  { id: 'inception', title: 'Inception', year: 2010, type: 'movie', rating: 8.4, genres: 'خيال علمي، أكشن', overview: 'لص يسرق الأسرار من الأحلام يُكلَّف بزرع فكرة في عقل رجل أعمال.', director: 'Christopher Nolan', cast: 'Leonardo DiCaprio, Joseph Gordon-Levitt', runtime: 148 },
  { id: 'batman', title: 'The Batman', year: 2022, type: 'movie', rating: 7.7, genres: 'أكشن، جريمة', overview: 'باتمان يحقق في سلسلة جرائم غامضة تهز غوثام.', director: 'Matt Reeves', cast: 'Robert Pattinson, Zoë Kravitz', runtime: 176 },
  { id: 'parasite', title: 'Parasite', year: 2019, type: 'movie', rating: 8.5, genres: 'إثارة، دراما', overview: 'عائلة فقيرة تتسلل تدريجيًا إلى حياة عائلة غنية.', director: 'Bong Joon Ho', cast: 'Song Kang-ho, Lee Sun-kyun', runtime: 132 },
  { id: 'breakingbad', title: 'Breaking Bad', year: 2008, type: 'show', rating: 9.5, genres: 'جريمة، دراما', overview: 'مدرس كيمياء يتحول إلى صانع مخدرات بعد تشخيصه بالسرطان.', director: 'Vince Gilligan', cast: 'Bryan Cranston, Aaron Paul', seasons: [7, 13, 13, 13, 16] },
  { id: 'got', title: 'Game of Thrones', year: 2011, type: 'show', rating: 9.2, genres: 'فانتازيا، دراما', overview: 'صراع عائلات نبيلة على العرش الحديدي في ويستروس.', director: 'David Benioff, D. B. Weiss', cast: 'Emilia Clarke, Kit Harington', seasons: [10, 10, 10, 10, 10, 10, 7, 6] },
  { id: 'lastofus', title: 'The Last of Us', year: 2023, type: 'show', rating: 8.8, genres: 'دراما، خيال علمي', overview: 'جويل يرافق إيلي عبر أمريكا ما بعد الانهيار.', director: 'Craig Mazin, Neil Druckmann', cast: 'Pedro Pascal, Bella Ramsey', seasons: [9, 7] },
  { id: 'friends', title: 'Friends', year: 1994, type: 'show', rating: 8.9, genres: 'كوميديا', overview: 'ستة أصدقاء يعيشون حياتهم في نيويورك.', director: 'David Crane, Marta Kauffman', cast: 'Jennifer Aniston, Courteney Cox, Matthew Perry', seasons: [24, 24, 25, 24, 24, 25, 24, 24, 24, 18] },
  { id: 'loki', title: 'Loki', year: 2021, type: 'show', rating: 8.2, genres: 'خيال علمي، فانتازيا', overview: 'لوكي يعمل مع هيئة تباين الزمن بعد سرقته التسراكت.', director: 'Kate Herron', cast: 'Tom Hiddleston, Owen Wilson', seasons: [6, 6] },
  { id: 'endgame', title: 'Avengers: Endgame', year: 2019, type: 'movie', rating: 8.2, genres: 'أكشن، مغامرة', overview: 'المنتقمون يجمعون قواهم لعكس ما فعله ثانوس.', director: 'Anthony & Joe Russo', cast: 'Robert Downey Jr., Chris Evans', runtime: 181 },
];

// أعمال MCU بترتيب الإصدار: [العنوان, السنة, النوع, المرحلة]
// النوع: film | series | special | oneshot
const MARVEL_RAW = [
  ['Iron Man', 2008, 'film', 1], ['The Incredible Hulk', 2008, 'film', 1],
  ['Iron Man 2', 2010, 'film', 1], ['Thor', 2011, 'film', 1],
  ['Captain America: The First Avenger', 2011, 'film', 1], ['The Consultant (One-Shot)', 2011, 'oneshot', 1],
  ['A Funny Thing Happened on the Way to Thor\'s Hammer (One-Shot)', 2011, 'oneshot', 1],
  ['The Avengers', 2012, 'film', 1], ['Item 47 (One-Shot)', 2012, 'oneshot', 1],
  ['Iron Man 3', 2013, 'film', 2], ['Agent Carter (One-Shot)', 2013, 'oneshot', 2],
  ['Agents of S.H.I.E.L.D. S1', 2013, 'series', 2], ['Thor: The Dark World', 2013, 'film', 2],
  ['All Hail the King (One-Shot)', 2014, 'oneshot', 2], ['Captain America: The Winter Soldier', 2014, 'film', 2],
  ['Guardians of the Galaxy', 2014, 'film', 2], ['Agent Carter S1', 2015, 'series', 2],
  ['Daredevil S1', 2015, 'series', 2], ['Avengers: Age of Ultron', 2015, 'film', 2],
  ['Ant-Man', 2015, 'film', 2], ['Agents of S.H.I.E.L.D. S3', 2015, 'series', 2],
  ['Jessica Jones S1', 2015, 'series', 2], ['Agent Carter S2', 2016, 'series', 2],
  ['Daredevil S2', 2016, 'series', 3], ['Captain America: Civil War', 2016, 'film', 3],
  ['Agents of S.H.I.E.L.D. S4', 2016, 'series', 3], ['Luke Cage S1', 2016, 'series', 3],
  ['Doctor Strange', 2016, 'film', 3], ['Iron Fist S1', 2017, 'series', 3],
  ['Guardians of the Galaxy Vol. 2', 2017, 'film', 3], ['Spider-Man: Homecoming', 2017, 'film', 3],
  ['The Defenders', 2017, 'series', 3], ['Inhumans', 2017, 'series', 3],
  ['Thor: Ragnarok', 2017, 'film', 3], ['The Punisher S1', 2017, 'series', 3],
  ['Runaways S1', 2017, 'series', 3], ['Agents of S.H.I.E.L.D. S5', 2017, 'series', 3],
  ['Black Panther', 2018, 'film', 3], ['Jessica Jones S2', 2018, 'series', 3],
  ['Avengers: Infinity War', 2018, 'film', 3], ['Cloak & Dagger S1', 2018, 'series', 3],
  ['Luke Cage S2', 2018, 'series', 3], ['Ant-Man and the Wasp', 2018, 'film', 3],
  ['Iron Fist S2', 2018, 'series', 3], ['Daredevil S3', 2018, 'series', 3],
  ['Runaways S2', 2018, 'series', 3], ['Captain Marvel', 2019, 'film', 3],
  ['Cloak & Dagger S2', 2019, 'series', 3], ['Avengers: Endgame', 2019, 'film', 3],
  ['Agents of S.H.I.E.L.D. S6', 2019, 'series', 3], ['Jessica Jones S3', 2019, 'series', 3],
  ['Spider-Man: Far From Home', 2019, 'film', 3], ['Runaways S3', 2019, 'series', 3],
  ['Agents of S.H.I.E.L.D. S7', 2020, 'series', 3], ['Helstrom', 2020, 'series', 3],
  ['WandaVision', 2021, 'series', 4], ['The Falcon and the Winter Soldier', 2021, 'series', 4],
  ['Loki S1', 2021, 'series', 4], ['Black Widow', 2021, 'film', 4],
  ['What If...? S1', 2021, 'series', 4], ['Shang-Chi and the Legend of the Ten Rings', 2021, 'film', 4],
  ['Eternals', 2021, 'film', 4], ['Hawkeye', 2021, 'series', 4],
  ['Spider-Man: No Way Home', 2021, 'film', 4], ['Moon Knight', 2022, 'series', 4],
  ['Doctor Strange in the Multiverse of Madness', 2022, 'film', 4], ['Ms. Marvel', 2022, 'series', 4],
  ['Thor: Love and Thunder', 2022, 'film', 4], ['I Am Groot S1', 2022, 'series', 4],
  ['She-Hulk: Attorney at Law', 2022, 'series', 4], ['Werewolf by Night', 2022, 'special', 4],
  ['Black Panther: Wakanda Forever', 2022, 'film', 4], ['The Guardians of the Galaxy Holiday Special', 2022, 'special', 4],
  ['Ant-Man and the Wasp: Quantumania', 2023, 'film', 5], ['Guardians of the Galaxy Vol. 3', 2023, 'film', 5],
  ['Secret Invasion', 2023, 'series', 5], ['I Am Groot S2', 2023, 'series', 5],
  ['Loki S2', 2023, 'series', 5], ['The Marvels', 2023, 'film', 5],
  ['What If...? S2', 2023, 'series', 5], ['Echo', 2024, 'series', 5],
  ['Deadpool & Wolverine', 2024, 'film', 5], ['Agatha All Along', 2024, 'series', 5],
  ['What If...? S3', 2024, 'series', 5], ['Your Friendly Neighborhood Spider-Man S1', 2025, 'series', 5],
  ['Captain America: Brave New World', 2025, 'film', 5], ['Daredevil: Born Again S1', 2025, 'series', 5],
  ['Thunderbolts*', 2025, 'film', 5], ['Ironheart', 2025, 'series', 5],
  ['The Fantastic Four: First Steps', 2025, 'film', 6], ['Eyes of Wakanda', 2025, 'series', 6],
  ['Marvel Zombies', 2025, 'series', 6], ['Wonder Man', 2026, 'series', 6],
  ['Daredevil: Born Again S2', 2026, 'series', 6], ['Avengers: Doomsday', 2026, 'film', 6],
  ['Avengers: Secret Wars', 2027, 'film', 6],
];
const MARVEL = MARVEL_RAW.map(([title, year, type, phase], i) => ({
  slug: 'mcu-' + i, title, year, type, phase,
}));

const CINEMAS = [
  { name: 'VOX Cinemas', ar: 'ڤوكس سينما', url: 'https://ksa.voxcinemas.com', cities: 'الرياض، جدة، الخبر، الدمام، تبوك وغيرها' },
  { name: 'Muvi Cinemas', ar: 'موفي سينما', url: 'https://www.muvicinemas.com', cities: 'الرياض، جدة، الدمام، الخبر، المدينة وغيرها' },
  { name: 'AMC Cinemas', ar: 'إيه إم سي', url: 'https://www.amccinemas.com', cities: 'الرياض، جدة، الدمام' },
  { name: 'Reel Cinemas', ar: 'ريل سينما', url: 'https://www.reelcinemas.com.sa', cities: 'الرياض، جدة' },
  { name: 'Empire Cinemas', ar: 'إمباير سينما', url: 'https://ksa.empirecinemas.com', cities: 'الرياض، الخبر، أبها' },
  { name: 'Cinepolis', ar: 'سينيبوليس', url: 'https://www.cinepolisgulf.com', cities: 'جدة، الدمام' },
];

module.exports = { SAMPLE, MARVEL, CINEMAS };
