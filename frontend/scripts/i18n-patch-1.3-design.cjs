// the 1.3 design strings (hover card, rings, unread divider, reactions, viewer, fonts, settings
// search): node scripts/i18n-patch-1.3-design.cjs
const fs = require('fs');
const path = require('path');

const K = [
  'All photos and videos',
  'Another reaction',
  'Family name',
  'Family name (optional)',
  'Family: {0}',
  'Font name',
  'Font name, e.g. Segoe UI Variable',
  'From a link…',
  'Installed on this computer…',
  'Line spacing',
  'Link to the font',
  'Loaded from that site each time WhatsZori starts, so the site sees your address. A Google Fonts link or a .woff2, .woff, .ttf or .otf file.',
  'Monospace',
  'Nothing matches “{0}”',
  'Only https:// links work.',
  'Rounded',
  'Show the status',
  'The theme’s',
  'Used across the app, whatever theme is on.',
  '{0} and {1} more are typing…',
  '{0} is typing…',
  '{0}: parts',
];

const PLURAL = '{n} unread message|{n} unread messages';

const T = {
  ru: [
    'Все фото и видео', 'Другая реакция', 'Название семейства', 'Название семейства (необязательно)', 'Семейство: {0}',
    'Название шрифта', 'Название шрифта, например Segoe UI Variable', 'По ссылке…', 'Установленный на компьютере…',
    'Межстрочный интервал', 'Ссылка на шрифт',
    'Загружается с этого сайта при каждом запуске WhatsZori, поэтому сайт видит ваш адрес. Ссылка Google Fonts или файл .woff2, .woff, .ttf или .otf.',
    'Моноширинный', 'Ничего не найдено по запросу «{0}»', 'Работают только ссылки https://', 'Скруглённый',
    'Показать статус', 'Из темы', 'Используется во всём приложении, какая бы тема ни была включена.',
    '{0} и ещё {1} печатают…', '{0} печатает…', '{0}: части',
    '{n} непрочитанное сообщение|{n} непрочитанных сообщения|{n} непрочитанных сообщений',
  ],
  uk: [
    'Усі фото й відео', 'Інша реакція', 'Назва сімейства', 'Назва сімейства (необов’язково)', 'Сімейство: {0}',
    'Назва шрифту', 'Назва шрифту, наприклад Segoe UI Variable', 'За посиланням…', 'Встановлений на комп’ютері…',
    'Міжрядковий інтервал', 'Посилання на шрифт',
    'Завантажується з цього сайту під час кожного запуску WhatsZori, тож сайт бачить вашу адресу. Посилання Google Fonts або файл .woff2, .woff, .ttf чи .otf.',
    'Моноширинний', 'Нічого не знайдено за запитом «{0}»', 'Працюють лише посилання https://', 'Заокруглений',
    'Показати статус', 'З теми', 'Використовується в усьому застосунку, хоч яка тема увімкнена.',
    '{0} і ще {1} друкують…', '{0} друкує…', '{0}: частини',
    '{n} непрочитане повідомлення|{n} непрочитані повідомлення|{n} непрочитаних повідомлень',
  ],
  kk: [
    'Барлық фото мен бейне', 'Басқа реакция', 'Отбасы атауы', 'Отбасы атауы (міндетті емес)', 'Отбасы: {0}',
    'Қаріп атауы', 'Қаріп атауы, мысалы Segoe UI Variable', 'Сілтеме арқылы…', 'Компьютерге орнатылған…',
    'Жол аралығы', 'Қаріпке сілтеме',
    'WhatsZori әр іске қосылғанда сол сайттан жүктеледі, сондықтан сайт сіздің мекенжайыңызды көреді. Google Fonts сілтемесі немесе .woff2, .woff, .ttf не .otf файлы.',
    'Тең енді', '«{0}» бойынша ештеңе табылмады', 'Тек https:// сілтемелері жұмыс істейді.', 'Дөңгеленген',
    'Статусты көрсету', 'Тақырыптағы', 'Қай тақырып қосулы болса да, бүкіл қолданбада қолданылады.',
    '{0} және тағы {1} адам жазып жатыр…', '{0} жазып жатыр…', '{0}: бөліктер',
    '{n} оқылмаған хабар|{n} оқылмаған хабар',
  ],
  uz: [
    'Barcha rasm va videolar', 'Boshqa reaksiya', 'Oila nomi', 'Oila nomi (ixtiyoriy)', 'Oila: {0}',
    'Shrift nomi', 'Shrift nomi, masalan Segoe UI Variable', 'Havola orqali…', 'Kompyuterga oʻrnatilgan…',
    'Qatorlar oraligʻi', 'Shriftga havola',
    'WhatsZori har safar ishga tushganda oʻsha saytdan yuklanadi, shuning uchun sayt manzilingizni koʻradi. Google Fonts havolasi yoki .woff2, .woff, .ttf yoki .otf fayl.',
    'Monoshirinli', '“{0}” boʻyicha hech narsa topilmadi', 'Faqat https:// havolalar ishlaydi.', 'Yumaloq',
    'Statusni koʻrsatish', 'Mavzudagi', 'Qaysi mavzu yoqilgan boʻlishidan qatʼi nazar, butun ilovada ishlatiladi.',
    '{0} va yana {1} kishi yozmoqda…', '{0} yozmoqda…', '{0}: qismlar',
    '{n} ta oʻqilmagan xabar|{n} ta oʻqilmagan xabar',
  ],
  tr: [
    'Tüm fotoğraflar ve videolar', 'Başka bir tepki', 'Aile adı', 'Aile adı (isteğe bağlı)', 'Aile: {0}',
    'Yazı tipi adı', 'Yazı tipi adı, ör. Segoe UI Variable', 'Bağlantıdan…', 'Bu bilgisayarda yüklü…',
    'Satır aralığı', 'Yazı tipi bağlantısı',
    'WhatsZori her başladığında o siteden yüklenir, bu yüzden site adresinizi görür. Bir Google Fonts bağlantısı ya da .woff2, .woff, .ttf veya .otf dosyası.',
    'Eş aralıklı', '“{0}” ile eşleşen bir şey yok', 'Yalnızca https:// bağlantıları çalışır.', 'Yuvarlak',
    'Durumu göster', 'Temanınki', 'Hangi tema açık olursa olsun uygulamanın her yerinde kullanılır.',
    '{0} ve {1} kişi daha yazıyor…', '{0} yazıyor…', '{0}: parçalar',
    '{n} okunmamış mesaj|{n} okunmamış mesaj',
  ],
  de: [
    'Alle Fotos und Videos', 'Andere Reaktion', 'Schriftfamilie', 'Schriftfamilie (optional)', 'Familie: {0}',
    'Schriftname', 'Schriftname, z. B. Segoe UI Variable', 'Über einen Link…', 'Auf diesem Computer installiert…',
    'Zeilenabstand', 'Link zur Schrift',
    'Wird bei jedem Start von WhatsZori von dieser Seite geladen, die Seite sieht also deine Adresse. Ein Google-Fonts-Link oder eine .woff2-, .woff-, .ttf- oder .otf-Datei.',
    'Nichtproportional', 'Nichts passt zu „{0}“', 'Nur https://-Links funktionieren.', 'Abgerundet',
    'Status anzeigen', 'Die des Themes', 'Gilt in der ganzen App, egal welches Theme an ist.',
    '{0} und {1} weitere schreiben…', '{0} schreibt…', '{0}: Teile',
    '{n} ungelesene Nachricht|{n} ungelesene Nachrichten',
  ],
  es: [
    'Todas las fotos y vídeos', 'Otra reacción', 'Nombre de la familia', 'Nombre de la familia (opcional)', 'Familia: {0}',
    'Nombre de la fuente', 'Nombre de la fuente, p. ej. Segoe UI Variable', 'Desde un enlace…', 'Instalada en este ordenador…',
    'Interlineado', 'Enlace a la fuente',
    'Se carga desde ese sitio cada vez que se inicia WhatsZori, así que el sitio ve tu dirección. Un enlace de Google Fonts o un archivo .woff2, .woff, .ttf u .otf.',
    'Monoespaciada', 'Nada coincide con «{0}»', 'Solo funcionan los enlaces https://', 'Redondeada',
    'Ver el estado', 'La del tema', 'Se usa en toda la app, sea cual sea el tema activo.',
    '{0} y {1} más están escribiendo…', '{0} está escribiendo…', '{0}: partes',
    '{n} mensaje sin leer|{n} mensajes sin leer',
  ],
};

const dir = path.join(__dirname, '..', 'src', 'i18n');
const plurals = JSON.parse(fs.readFileSync(path.join(dir, 'plurals.json'), 'utf8'));
if (!plurals.includes(PLURAL)) {
  plurals.push(PLURAL);
  fs.writeFileSync(path.join(dir, 'plurals.json'), JSON.stringify(plurals, null, 2) + '\n');
}
for (const [code, vals] of Object.entries(T)) {
  if (vals.length !== K.length + 1) throw new Error(`${code}: ${vals.length} values for ${K.length + 1}`);
  const file = path.join(dir, 'locales', `${code}.json`);
  const dict = JSON.parse(fs.readFileSync(file, 'utf8'));
  K.forEach((k, i) => (dict[k] = vals[i]));
  dict[PLURAL] = vals[K.length];
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + '\n');
}
console.log('ok');
