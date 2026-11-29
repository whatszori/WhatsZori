// adds the 1.2.1 strings to every dictionary (run once: node scripts/i18n-patch-1.2.1.cjs)
const fs = require('fs');
const path = require('path');

const ABOUT =
  'Voice notes are turned into text right here, with whisper.cpp: the audio never leaves this computer. It needs the engine and a speech model, downloaded once from whisper.cpp’s GitHub and Hugging Face pages and checked against known checksums. Any language; the bigger model makes fewer mistakes and takes longer.';

const add = {
  ru: {
    'Ready · accurate model': 'Готово · точная модель',
    'Ready · fast model': 'Готово · быстрая модель',
    '{0} of {1}': '{0} из {1}',
    [ABOUT]:
      'Голосовые превращаются в текст прямо здесь, с помощью whisper.cpp: звук не покидает этот компьютер. Нужны движок и речевая модель — они скачиваются один раз со страниц whisper.cpp на GitHub и Hugging Face и сверяются с известными контрольными суммами. Любой язык; большая модель ошибается реже, но работает дольше.',
  },
  uk: {
    'Ready · accurate model': 'Готово · точна модель',
    'Ready · fast model': 'Готово · швидка модель',
    '{0} of {1}': '{0} з {1}',
    [ABOUT]:
      'Голосові перетворюються на текст просто тут, за допомогою whisper.cpp: звук не залишає цей комп’ютер. Потрібні рушій і мовна модель — вони завантажуються один раз зі сторінок whisper.cpp на GitHub і Hugging Face та звіряються з відомими контрольними сумами. Будь-яка мова; більша модель помиляється рідше, але працює довше.',
  },
  kk: {
    'Ready · accurate model': 'Дайын · дәл модель',
    'Ready · fast model': 'Дайын · жылдам модель',
    '{0} of {1}': '{0} / {1}',
    [ABOUT]:
      'Дауыстық хабарлар осы жерде, whisper.cpp арқылы мәтінге айналады: дыбыс бұл компьютерден шықпайды. Қозғалтқыш пен сөйлеу моделі қажет — олар whisper.cpp-тің GitHub және Hugging Face беттерінен бір рет жүктеліп, белгілі бақылау қосындыларымен тексеріледі. Кез келген тіл; үлкен модель аз қателеседі, бірақ ұзағырақ істейді.',
  },
  uz: {
    'Ready · accurate model': 'Tayyor · aniq model',
    'Ready · fast model': 'Tayyor · tezkor model',
    '{0} of {1}': '{0} / {1}',
    [ABOUT]:
      'Ovozli xabarlar shu yerning oʻzida, whisper.cpp yordamida matnga aylanadi: ovoz bu kompyuterdan chiqmaydi. Dvijok va nutq modeli kerak — ular whisper.cpp’ning GitHub va Hugging Face sahifalaridan bir marta yuklab olinadi va maʼlum nazorat summalari bilan tekshiriladi. Istalgan til; katta model kamroq xato qiladi, lekin uzoqroq ishlaydi.',
  },
  tr: {
    'Ready · accurate model': 'Hazır · doğru model',
    'Ready · fast model': 'Hazır · hızlı model',
    '{0} of {1}': '{0} / {1}',
    [ABOUT]:
      'Sesli mesajlar tam burada, whisper.cpp ile metne dönüştürülür: ses bu bilgisayardan hiç çıkmaz. Bir motor ve bir konuşma modeli gerekir; ikisi de whisper.cpp’nin GitHub ve Hugging Face sayfalarından bir kez indirilir ve bilinen sağlama toplamlarıyla doğrulanır. Her dil; büyük model daha az hata yapar ama daha uzun sürer.',
  },
  de: {
    'Ready · accurate model': 'Bereit · genaues Modell',
    'Ready · fast model': 'Bereit · schnelles Modell',
    '{0} of {1}': '{0} von {1}',
    [ABOUT]:
      'Sprachnachrichten werden direkt hier mit whisper.cpp in Text umgewandelt: Der Ton verlässt diesen Computer nie. Dafür braucht es die Engine und ein Sprachmodell, die einmal von den GitHub- und Hugging-Face-Seiten von whisper.cpp geladen und mit bekannten Prüfsummen abgeglichen werden. Jede Sprache; das größere Modell macht weniger Fehler und braucht länger.',
  },
  es: {
    'Ready · accurate model': 'Listo · modelo preciso',
    'Ready · fast model': 'Listo · modelo rápido',
    '{0} of {1}': '{0} de {1}',
    [ABOUT]:
      'Las notas de voz se convierten en texto aquí mismo, con whisper.cpp: el audio nunca sale de este ordenador. Hacen falta el motor y un modelo de voz, que se descargan una vez desde las páginas de whisper.cpp en GitHub y Hugging Face y se comprueban con sumas de verificación conocidas. Cualquier idioma; el modelo grande se equivoca menos y tarda más.',
  },
};

for (const [code, entries] of Object.entries(add)) {
  const file = path.join(__dirname, '..', 'src', 'i18n', 'locales', `${code}.json`);
  const dict = JSON.parse(fs.readFileSync(file, 'utf8'));
  Object.assign(dict, entries);
  fs.writeFileSync(file, JSON.stringify(dict, null, 2) + '\n');
}
console.log('ok');
