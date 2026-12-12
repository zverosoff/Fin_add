// frontend/src/composables/useReceiptOCR.js

export function preprocessImage(file) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext('2d');

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = imageData.data;

      let totalBrightness = 0;
      for (let i = 0; i < data.length; i += 4) {
        totalBrightness += (data[i] + data[i + 1] + data[i + 2]) / 3;
      }
      const avgBrightness = totalBrightness / (data.length / 4);
      const isDarkTheme = avgBrightness < 128;

      for (let i = 0; i < data.length; i += 4) {
        let gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (isDarkTheme) gray = 255 - gray;

        const v = gray > 180 ? 0 : 255;
        data[i] = data[i + 1] = data[i + 2] = v;
      }

      ctx.putImageData(imageData, 0, 0);
      canvas.toBlob(blob => resolve(blob), 'image/png');
    };
    img.onerror = () => resolve(file);
    img.src = URL.createObjectURL(file);
  });
}

export async function recognizeText(file, onProgress) {
  if (!window.Tesseract) throw new Error('Tesseract.js не загрузился');

  const worker = await Tesseract.createWorker('rus+eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        const pct = Math.round((m.progress || 0) * 100);
        onProgress?.(pct);
      }
    },
  });

  await worker.setParameters({
    tessedit_pageseg_mode: '6',
  });

  const { data } = await worker.recognize(file);
  await worker.terminate();

  const textLines = [];
  if (data.lines && Array.isArray(data.lines)) {
    for (const line of data.lines) {
      const t = (line.text || '').trim();
      if (!t) continue;
      textLines.push({ text: t, bbox: line.bbox || null });
    }
  } else {
    const lines = (data.text || '').split('\n');
    for (const l of lines) {
      const t = l.trim();
      if (!t) continue;
      textLines.push({ text: t, bbox: null });
    }
  }

  return { lines: textLines, width: data.imageWidth || 0, height: data.imageHeight || 0 };
}

// ============================================================
// ОБЩИЕ УТИЛИТЫ
// ============================================================
const MONTHS = {
  'января': 0, 'февраля': 1, 'марта': 2, 'апреля': 3, 'мая': 4, 'июня': 5,
  'июля': 6, 'августа': 7, 'сентября': 8, 'октября': 9, 'ноября': 10, 'декабря': 11
};

// ============================================================
// КАТЕГОРИЗАЦИЯ
// ============================================================
// Список категорий приложения (используется как справочник).
const CATEGORY_WORDS = [
  'Продукты', 'Фастфуд', 'Переводы', 'Заправки', 'Сервис',
  'Кафе и рестораны', 'Транспорт', 'Развлечения', 'Здоровье',
  'Аптеки', 'Одежда и обувь', 'Разное', 'Коммунальные',
  'Связь', 'Подписки', 'Выдача наличных', 'Пополнение'
];

// Словари ключевых слов для каждой категории.
// Проверка идёт по нормализованному тексту (lowercase, ё→е, без лишних символов).
// Порядок в массиве CATEGORY_RULES имеет значение: более специфичные категории
// должны идти раньше общих (например, «Кафе и рестораны» раньше «Продуктов»).
const CATEGORY_RULES = [
  {
    category: 'Выдача наличных',
    keywords: [
      'выдача наличных', 'снятие наличных', 'снятие', 'выдача',
      'банкомат', 'atm', 'cash out', 'cash withdrawal', 'наличные'
    ]
  },
  {
    category: 'Пополнение',
    keywords: [
      'пополнение', 'пополнить', 'deposit', 'top up', 'topup',
      'зачисление', 'пополнение счета', 'пополнение карты', 'внесение наличных'
    ]
  },
  {
    category: 'Переводы',
    keywords: [
      'перевод', 'переводы', 'перевод людям', 'p2p', 'сбп',
      'по номеру телефона', 'по номеру карты', 'межбанковский',
      'transfer', 'перевод на карту', 'перевод со счета', 'перевод на счет'
    ]
  },
  {
    category: 'Аптеки',
    keywords: [
      'аптека', 'аптеки', 'аптечный', 'горздрав', 'ригла', 'апрель',
      'здравсити', 'планета здоровья', '36.6', 'тридцать шесть и шесть',
      'фармленд', 'фарма', 'медтехника', 'аптека 36', 'аптека вита', 'неофарм'
    ]
  },
  {
    category: 'Здоровье',
    keywords: [
      'клиника', 'медцентр', 'медицин', 'больниц', 'поликлиник', 'стоматолог',
      'доктор', 'врач', 'анализ', 'мрт', 'кт', 'узи', 'инвитро', 'гемотест',
      'медси', 'см-клиника', 'мед. центр', 'health', 'clinic'
    ]
  },
  {
    category: 'Заправки',
    keywords: [
      'азс', 'азк', 'заправка', 'заправк', 'топливо', 'бензин', 'fuel',
      'лукойл', 'lukoil', 'газпромнефть', 'gazpromneft', 'роснефть', 'rosneft',
      'тнк', 'tnk', 'башнефть', 'bashneft', 'нефтьмагистраль', 'татнефть',
      'shell', 'шелл', 'bp', 'тебойл', 'teboil', 'ирбис', 'ирбис азс',
      'трасса', 'нефтемагистраль'
    ]
  },
  {
    category: 'Транспорт',
    keywords: [
      'такси', 'taxi', 'яндекс.такси', 'яндекс такси', 'yandex.taxi', 'uber',
      'ситимобил', 'gett', 'метро', 'metro', 'автобус', 'троллейбус', 'трамвай',
      'электричка', 'ржд', 'rzd', 'аэроэкспресс', 'aeroexpress', 'каршеринг',
      'делимобиль', 'belka', 'яндекс драйв', 'yandex drive', 'самокат', 'whoosh',
      'urbo', 'юрбо', 'парковка', 'parking', 'проездной', 'транспорт'
    ]
  },
  {
    category: 'Фастфуд',
    keywords: [
      'фастфуд', 'fastfood', 'фаст-фуд', 'вкусно и точка', 'вкусно точка',
      'mcdonald', 'макдоналдс', 'макдак', 'burger king', 'бургер кинг',
      'kfc', 'кфс', 'subway', 'сабвей', 'додо', 'dodo', 'папа джонс',
      'papa johns', 'территория пиццы', 'пицца', 'шаурма', 'шаверма',
      'блинчики', 'блинная', 'столовая', 'шашлык', 'sushi', 'суши',
      'роллы', 'wok', 'вок', 'hot dog', 'хот-дог', 'наггетс'
    ]
  },
  {
    category: 'Кафе и рестораны',
    keywords: [
      'кафе', 'кофейня', 'кофе', 'coffee', 'cafe', 'restaurant', 'ресторан',
      'бар', 'bar', 'паб', 'pub', 'столовая', 'ресторан', 'бистро', 'bistro',
      'чайхана', 'пиццерия', 'пицца', 'pizza', 'суши', 'роллы', 'sushi',
      'старбакс', 'starbucks', 'шоколадница', 'кофе хауз', 'кофехауз',
      'surf coffee', 'one price coffee', 'costa', 'cofix', 'даблби',
      'дабл би', 'кофемания', 'булочная', 'кондитерская', 'пекарня',
      'хлеб', 'пекарня', 'кулинария'
    ]
  },
  {
    category: 'Продукты',
    keywords: [
      'продукты', 'продуктов', 'супермаркет', 'supermarket', 'универсам',
      'магазин', 'hypermarket', 'гипермаркет', 'пятерочка', 'пятёрочка',
      'pyaterochka', 'пятерочка', 'магнит', 'magnit', 'лента', 'lenta',
      'ашан', 'auchan', 'атак', 'atak', 'дикси', 'dixy', 'перекресток',
      'перекрёсток', 'perekrestok', 'окей', 'okey', 'метро', 'metro cash',
      'metro', 'самбери', 'samberi', 'верный', 'verny', 'да!', 'spar',
      'спар', 'бристоль', 'bristol', 'красное белое', 'красное&белое',
      'fix price', 'фикс прайс', 'светофор', 'светлофор', 'авоська',
      'азбука вкуса', 'вкусвилл', 'vkusvill', 'вкусвил', 'глобус',
      'глобус гурмэ', 'ярче', 'lar', 'леруа', 'лента', 'окей'
    ]
  },
  {
    category: 'Одежда и обувь',
    keywords: [
      'одежда', 'обувь', 'магазин одежды', 'бутик', 'zara', 'зара',
      'h&m', 'hm', 'uniqlo', 'юникло', 'adidas', 'адидас', 'nike', 'найк',
      'puma', 'пума', 'reebok', 'рибок', 'decathlon', 'декатлон',
      'спортмастер', 'sportmaster', 'wildberries', 'вайлдберриз',
      'ozon', 'озон', 'lamoda', 'ламода', 'sportmaster', 'new balance',
      'newbalance', 'ecru', 'экко', 'ecco', 'respect', 'респект',
      'befree', 'бефри', 'ostin', 'остин', 'incity', 'инсити',
      'love republic', 'лав репаблик', 'mango', 'манго', 'твое',
      'твоё', 'modis', 'модис'
    ]
  },
  {
    category: 'Развлечения',
    keywords: [
      'кино', 'cinema', 'movie', 'театр', 'theater', 'концерт', 'concert',
      'боулинг', 'bowling', 'бильярд', 'billiard', 'караоке', 'karaoke',
      'квест', 'quest', 'зоопарк', 'zoo', 'музей', 'museum', 'парк',
      'парк развлечений', 'аквапарк', 'аттракцион', 'стелла', 'steam',
      'playstation', 'xbox', 'nintendo', 'dota', 'танцы', 'dance',
      'фитнес', 'fitness', 'спортзал', 'gym', 'бассейн', 'pool',
      'скалолазание', 'йога', 'yoga', 'спа', 'spa', 'сауна', 'sauna'
    ]
  },
  {
    category: 'Коммунальные',
    keywords: [
      'жкх', 'квартплата', 'коммунальные', 'коммуналка', 'энергосбыт',
      'водоканал', 'горводоканал', 'теплоэнерго', 'мосэнерго', 'мосэнергосбыт',
      'газпром межрегионгаз', 'газ', 'электроэнергия', 'отопление',
      'капремонт', 'управляющая компания', 'ук ', 'тсж', 'жск',
      'домофон', 'вывоз мусора', 'тко', 'региональный оператор'
    ]
  },
  {
    category: 'Связь',
    keywords: [
      'связь', 'мобильная связь', 'мтс', 'mts', 'билайн', 'beeline',
      'мегафон', 'megafon', 'теле2', 'tele2', 'йота', 'yota', 'сбермобайл',
      'sbermobile', 'ттк', 'ttk', 'дом.ру', 'domru', 'ростелеком',
      'rostelecom', 'билайн домашний', 'интернет', 'internet', 'провайдер',
      'мгтс', 'mgts', 'активист', 'интерсвязь'
    ]
  },
  {
    category: 'Подписки',
    keywords: [
      'подписка', 'subscription', 'яндекс плюс', 'yandex plus', 'яндекс.плюс',
      'yandex.plus', 'кинопоиск', 'kinopoisk', 'ivi', 'ivi.ru', 'okko',
      'okko.tv', 'start', 'start.ru', 'more.tv', 'moretv', 'premier',
      'premier.one', 'wink', 'wink.ru', 'netflix', 'нетфликс', 'spotify',
      'спотифай', 'apple music', 'apple one', 'icloud', 'apple id',
      'google one', 'youtube premium', 'youtube', 'tinder', 'bumble',
      'telegram premium', 'boosty', 'бусти', 'patreon', 'патреон',
      'adobe', 'microsoft 365', 'office 365', 'dropbox', 'notion',
      'яндекс музыка', 'yandex music', 'vk музыка', 'vk music',
      'сберзвук', 'zvuk', 'звук', 'litres', 'литрес', 'mybook', 'майбук'
    ]
  },
  {
    category: 'Сервис',
    keywords: [
      'сервис', 'service', 'ремонт', 'repair', 'химчистка', 'dry cleaning',
      'парикмахерская', 'barbershop', 'барбершоп', 'салон', 'salon',
      'маникюр', 'manicure', 'педикюр', 'pedicure', 'косметика',
      'косметолог', 'визаж', 'makeup', 'фотостудия', 'фото', 'photo',
      'копицентр', 'копия', 'печать', 'print', 'нотариус', 'нотариат',
      'юрист', 'юридические', 'бухгалтер', 'бухгалтерия', 'клининг',
      'уборка', 'cleaning', 'грузоперевозки', 'грузчик', 'эвакуатор',
      'автосервис', 'шиномонтаж', 'сто', 'мойка', 'автомойка',
      'car wash', 'авто', 'запчасти', 'автозапчасти'
    ]
  }
];

// Нормализация текста: нижний регистр, ё→е, схлопывание пробелов, удаление мусорных символов.
function normalizeText(text) {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[|•·\-\+−_/\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Проверка: содержит ли нормализованный текст хотя бы одно из ключевых слов.
function containsKeyword(normalizedText, keyword) {
  if (!normalizedText || !keyword) return false;
  return normalizedText.includes(normalizeText(keyword));
}

// Основная функция определения категории.
// Принимает массив строк-кандидатов в порядке приоритета:
//   1) название операции
//   2) следующая строка (часто там "Оплата товаров и услуг", категория и т.п.)
//   3) предыдущая строка
//   4) весь контекст (на случай, если категория указана отдельно)
function extractCategory(...texts) {
  const candidates = texts
    .filter(Boolean)
    .map(normalizeText)
    .filter(Boolean);

  if (!candidates.length) return 'Прочее';

  // 1. Сначала проверяем название операции (первый кандидат) по всем правилам.
  const primary = candidates[0];
  for (const rule of CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (containsKeyword(primary, kw)) return rule.category;
    }
  }

  // 2. Затем — остальные кандидаты в порядке приоритета.
  for (let i = 1; i < candidates.length; i++) {
    for (const rule of CATEGORY_RULES) {
      for (const kw of rule.keywords) {
        if (containsKeyword(candidates[i], kw)) return rule.category;
      }
    }
  }

  // 3. Фолбэк: ищем по всему объединённому тексту (на случай, если ключевое слово
  //    разбито переносами или находится в другой строке).
  const combined = candidates.join(' ');
  for (const rule of CATEGORY_RULES) {
    for (const kw of rule.keywords) {
      if (containsKeyword(combined, kw)) return rule.category;
    }
  }

  return 'Прочее';
}

function detectBankType(lines) {
  const fullText = lines.map(l => l.text).join(' ').toLowerCase();

  let tbankScore = 0;
  let sberScore = 0;

  if (fullText.includes('т-банк') || fullText.includes('tbank') || fullText.includes('тинькофф')) tbankScore += 2;
  if (fullText.includes('black') || fullText.includes('блек')) tbankScore += 1;
  if (fullText.includes('кэшбэк') && fullText.includes('руб')) tbankScore += 1;

  if (fullText.includes('сбер') || fullText.includes('sber')) sberScore += 2;
  if (fullText.includes('спасибо') || fullText.includes('бонусов')) sberScore += 1;
  if (fullText.includes('оплата товаров и услуг')) sberScore += 1;
  if (fullText.includes('переводы людям')) sberScore += 1;

  if (tbankScore > sberScore) return 'tbank';
  if (sberScore > tbankScore) return 'sber';
  return null;
}

function isValidBankScreenshot(lines) {
  const fullText = lines.map(l => l.text).join(' ').toLowerCase();
  const bankMarkers = ['₽', 'руб', 'оплата', 'перевод', 'баланс', 'карта', 'счёт', 'счет', 'сбер', 'т-банк', 'tbank', 'история', 'операции'];
  let foundMarkers = 0;
  for (const marker of bankMarkers) {
    if (fullText.includes(marker)) foundMarkers++;
  }
  if (foundMarkers < 2) return false;

  let russianLettersCount = 0;
  let totalCharsCount = 0;
  for (const line of lines) {
    const t = line.text || '';
    totalCharsCount += t.length;
    for (let i = 0; i < t.length; i++) {
      if (t.charCodeAt(i) >= 1040 && t.charCodeAt(i) <= 1103) {
        russianLettersCount++;
      }
    }
  }
  if (totalCharsCount > 0 && (russianLettersCount / totalCharsCount) < 0.15) {
    return false;
  }
  return true;
}

// ============================================================
// ПАРСЕР ДЛЯ Т-БАНКА
// ============================================================
function parseTbank(lines) {
  const parsedItems = [];
  const now = new Date();
  let defaultYear = now.getFullYear();

  const DATE_WORD_RE = /^(Сегодня|Вчера|Позавчера)/i;
  const DATE_NUM_RE = /(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)/i;
  const TIME_RE = /(\d{2}:\d{2})/;

  const AMOUNT_RE = /([+\-−])\s*(\d[\d\s]*(?:[.,]\d{1,2})?)\s*(?:₽|p|P|р|Р)?/;
  const JUNK_RE = /^(траты|доходы|счета и карты|без переводов|операции|октябрь|сентябрь|баланс|всего|расходы|поступления)/i;

  const dateAnchors = [];
  for (const line of lines) {
    const text = (line.text || '').trim();
    let foundDate = null;

    if (DATE_WORD_RE.test(text)) {
      const word = text.match(DATE_WORD_RE)[0].toLowerCase();
      foundDate = new Date();
      if (word === 'вчера') foundDate.setDate(foundDate.getDate() - 1);
      else if (word === 'позавчера') foundDate.setDate(foundDate.getDate() - 2);
    } else {
      const dateMatch = text.match(DATE_NUM_RE);
      if (dateMatch) {
        const day = parseInt(dateMatch[1], 10);
        const month = MONTHS[dateMatch[2].toLowerCase()];
        let year = defaultYear;
        if (month > now.getMonth()) year -= 1;
        foundDate = new Date(year, month, day, 12, 0, 0);
      }
    }

    if (foundDate && line.bbox) {
      dateAnchors.push({ y: line.bbox.y0, date: foundDate });
    }
  }

  dateAnchors.sort((a, b) => a.y - b.y);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const text = (line.text || '').trim();
    if (!text) continue;

    const y = line.bbox ? line.bbox.y0 : 0;
    const x = line.bbox ? line.bbox.x0 : 0;

    // Пропускаем строки с заголовками дат
    if (DATE_WORD_RE.test(text)) continue;
    if (DATE_NUM_RE.test(text) && /[+\-−]\s*\d/.test(text)) continue;

    if (JUNK_RE.test(text)) continue;

    const amountMatch = text.match(AMOUNT_RE);
    if (!amountMatch) continue;

    const sign = amountMatch[1];
    const rawAmount = amountMatch[2].replace(/\s+/g, '').replace(',', '.');
    let amount = parseFloat(rawAmount);

    if (isNaN(amount) || amount <= 0) continue;

    const type = sign === '+' ? 'income' : 'expense';
    amount = Math.round(amount * 100) / 100;

    let timeStr = null;
    const currentTimeMatch = text.match(TIME_RE);
    if (currentTimeMatch) {
      timeStr = currentTimeMatch[1];
    } else if (i > 0) {
      const prevText = lines[i - 1].text || '';
      const prevTimeMatch = prevText.match(TIME_RE);
      if (prevTimeMatch) timeStr = prevTimeMatch[1];
    }

    let description = text.replace(amountMatch[0], '').trim();
    if (timeStr) description = description.replace(timeStr, '').trim();
    description = description.replace(/[|•·\-\+−₽]/g, '').trim();

    if (!description || description.length < 2 || /^\d+$/.test(description) || description.toLowerCase() === 'black') {
      if (i - 1 >= 0 && lines[i - 1].bbox) {
        const prevText = lines[i - 1].text.trim().replace(TIME_RE, '').trim();
        const prevY = lines[i - 1].bbox.y0;
        const prevX = lines[i - 1].bbox.x0;

        if (!AMOUNT_RE.test(prevText) && !JUNK_RE.test(prevText) && !DATE_WORD_RE.test(prevText) && !DATE_NUM_RE.test(prevText)) {
          if (Math.abs(prevX - x) < 150 || Math.abs(prevY - y) < 60) {
            description = prevText;
          }
        }
      }
    }

    if (!description || description.length < 2) description = 'Операция';

    let opDate = null;
    let dateUncertain = true;

    for (let d = dateAnchors.length - 1; d >= 0; d--) {
      if (dateAnchors[d].y < y) {
        opDate = new Date(dateAnchors[d].date);
        dateUncertain = false;
        break;
      }
    }

    if (!opDate) {
      opDate = new Date();
      dateUncertain = true;
    }

    if (timeStr) {
      const [h, m] = timeStr.split(':').map(Number);
      opDate.setHours(h, m, 0, 0);
    } else {
      opDate.setHours(12, 0, 0, 0);
    }

    // ✅ КАТЕГОРИЗАЦИЯ: собираем контекст из соседних строк.
    const nextLine = (lines[i + 1]?.text || '').trim();
    const prevLine = (lines[i - 1]?.text || '').trim();
    const nextNextLine = (lines[i + 2]?.text || '').trim();

    const category = extractCategory(
      description,
      nextLine,
      nextNextLine,
      prevLine
    );

    let opBbox = line.bbox;
    if (lines[i - 1] && lines[i - 1].bbox && line.bbox && description === lines[i - 1].text.trim()) {
      const l1 = lines[i - 1].bbox;
      const l2 = line.bbox;
      opBbox = {
        x0: Math.min(l1.x0, l2.x0),
        y0: Math.min(l1.y0, l2.y0),
        x1: Math.max(l1.x1, l2.x1),
        y1: Math.max(l1.y1, l2.y1)
      };
    }

    parsedItems.push({
      type: 'op',
      y,
      hasTime: !!timeStr,
      opData: {
        name: description.slice(0, 80),
        amount,
        type,
        category,
        date: opDate.toISOString(),
        dateUncertain,
        bbox: opBbox
      }
    });
  }
  return parsedItems;
}

// ============================================================
// ПАРСЕР ДЛЯ СБЕРА
// ============================================================
function parseSber(lines) {
  const parsedItems = [];
  const now = new Date();
  let defaultYear = now.getFullYear();

  const DATE_WORD_RE = /^(Сегодня|Вчера|Позавчера)/i;
  const DATE_NUM_RE = /(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)(?:[,\s]+([а-я]{2}))?/i;
  const TIME_RE = /(\d{2}:\d{2})/;

  const SBER_AMOUNT_RE = /([+\-−]?)\s*(\d[\d\s]*(?:[.,]\d{2})?)\s*[₽pPрР]?\s*$/;

  let listStartY = 0;
  for (const line of lines) {
    const text = (line.text || '').trim();
    if (DATE_WORD_RE.test(text) || DATE_NUM_RE.test(text)) {
      listStartY = line.bbox ? line.bbox.y0 : 0;
      break;
    }
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const text = (line.text || '').trim();
    if (!text) continue;
    const y = line.bbox ? line.bbox.y0 : 0;

    if (y < listStartY - 10) continue;

    // Пропускаем заголовки дат
    let foundDate = null;
    if (DATE_WORD_RE.test(text)) {
      const word = text.match(DATE_WORD_RE)[0].toLowerCase();
      foundDate = new Date();
      if (word === 'вчера') foundDate.setDate(foundDate.getDate() - 1);
      else if (word === 'позавчера') foundDate.setDate(foundDate.getDate() - 2);
    } else {
      const dateMatch = text.match(DATE_NUM_RE);
      if (dateMatch) {
        const day = parseInt(dateMatch[1], 10);
        const month = MONTHS[dateMatch[2].toLowerCase()];
        let year = defaultYear;
        if (month > now.getMonth()) year -= 1;
        foundDate = new Date(year, month, day, 12, 0, 0);
      }
    }

    if (foundDate) {
      foundDate.setHours(12, 0, 0, 0);
      parsedItems.push({ type: 'date', y, date: foundDate });
      continue;
    }

    const amountMatch = text.match(SBER_AMOUNT_RE);
    if (!amountMatch) continue;

    const sign = amountMatch[1];
    const rawAmount = amountMatch[2].replace(/\s+/g, '').replace(',', '.');
    let amount = parseFloat(rawAmount);
    if (isNaN(amount) || amount <= 0) continue;

    const type = sign === '+' ? 'income' : 'expense';
    amount = Math.round(amount * 100) / 100;

    let opHour = 12;
    let opMin = 0;
    let hasTime = false;

    const timeMatch = text.match(TIME_RE);
    if (timeMatch) {
      const [h, m] = timeMatch[1].split(':').map(Number);
      opHour = h;
      opMin = m;
      hasTime = true;
    }

    let description = text.replace(amountMatch[0], '').trim();
    if (timeMatch) description = description.replace(timeMatch[1], '').trim();
    description = description.replace(/[|•·\-\+−]/g, '').trim();

    if (!description || description.length < 2 || /^\d+$/.test(description)) {
      if (i - 1 >= 0 && !DATE_WORD_RE.test(lines[i - 1].text) && !DATE_NUM_RE.test(lines[i - 1].text)) {
        description = lines[i - 1].text;
      }
    }

    if (description.length > 80 && description.includes('.')) continue;
    if (!description) description = 'Операция';

    // ✅ КАТЕГОРИЗАЦИЯ: собираем контекст из соседних строк.
    const nextLine = (lines[i + 1]?.text || '').trim();
    const nextNextLine = (lines[i + 2]?.text || '').trim();
    const prevLine = (lines[i - 1]?.text || '').trim();

    const category = extractCategory(
      description,
      nextLine,
      nextNextLine,
      prevLine
    );

    parsedItems.push({
      type: 'op',
      y,
      opHour,
      opMin,
      hasTime,
      opData: { name: description.slice(0, 80), amount, type, category, bbox: line.bbox }
    });
  }
  return parsedItems;
}

// ============================================================
// ГЛАВНАЯ ФУНКЦИЯ
// ============================================================
export function parseBankScreenshot(textLines, currentBankType = 'tbank') {
  if (!textLines || !textLines.length) return { operations: [], suggestedBank: null };

  const detectedBank = detectBankType(textLines);
  const suggestedBank = (detectedBank && detectedBank !== currentBankType) ? detectedBank : null;

  if (!isValidBankScreenshot(textLines)) {
    throw new Error('Этот скриншот не похож на выписку из банка. Попробуйте загрузить скриншот операций.');
  }

  const lines = [...textLines].sort((a, b) => {
    if (!a.bbox || !b.bbox) return 0;
    return a.bbox.y0 - b.bbox.y0;
  });

  let parsedItems = [];
  if (currentBankType === 'sber') {
    parsedItems = parseSber(lines);
  } else {
    parsedItems = parseTbank(lines);
  }

  if (parsedItems.length === 0 && suggestedBank) {
    return { operations: [], suggestedBank };
  }

  if (parsedItems.length === 0) {
    throw new Error('Не удалось распознать операции. Убедитесь, что на скриншоте есть список операций с суммами.');
  }

  const operations = [];
  const now = new Date();

  if (currentBankType === 'tbank') {
    for (const item of parsedItems) {
      if (item.type === 'op') {
        const opDate = new Date(item.opData.date);
        const isToday = opDate.toDateString() === now.toDateString();

        if (isToday && !item.hasTime) {
          opDate.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
          item.opData.date = opDate.toISOString();
        }

        operations.push(item.opData);
      }
    }
  } else {
    let currentDate = new Date();
    currentDate.setHours(12, 0, 0, 0);
    let currentOpsGroup = [];
    let isUncertainGroup = false;

    for (let i = parsedItems.length - 1; i >= 0; i--) {
      const item = parsedItems[i];
      if (item.type === 'op') {
        currentOpsGroup.push(item);
      } else if (item.type === 'date') {
        currentDate = item.date;
        for (const op of currentOpsGroup) {
          const finalDate = new Date(currentDate);

          const isToday = finalDate.toDateString() === now.toDateString();
          if (isToday && !op.hasTime) {
            finalDate.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
          } else {
            finalDate.setHours(op.opHour, op.opMin, 0, 0);
          }

          operations.push({ ...op.opData, date: finalDate.toISOString(), dateUncertain: isUncertainGroup });
        }
        currentOpsGroup = [];
        isUncertainGroup = false;
        currentDate = new Date(currentDate);
        currentDate.setDate(currentDate.getDate() + 1);
      }
    }

    for (const op of currentOpsGroup) {
      const finalDate = new Date(currentDate);
      const isToday = finalDate.toDateString() === now.toDateString();

      if (isToday && !op.hasTime) {
        finalDate.setHours(now.getHours(), now.getMinutes(), now.getSeconds());
      } else {
        finalDate.setHours(op.opHour, op.opMin, 0, 0);
      }

      operations.push({ ...op.opData, date: finalDate.toISOString(), dateUncertain: true });
    }
    operations.reverse();
  }

  const validatedOperations = operations.map((op) => {
    let isSuspicious = false;
    let suspicionReason = '';

    if (op.name.length < 3 || /^[^а-яА-ЯёЁa-zA-Z]+$/.test(op.name)) {
      isSuspicious = true;
      suspicionReason = 'Непонятное название';
    }

    const lowerName = op.name.toLowerCase();
    if (lowerName.includes('траты') || lowerName.includes('доходы') || lowerName.includes('баланс') || lowerName.includes('итого')) {
      isSuspicious = true;
      suspicionReason = 'Похоже на системную информацию';
    }

    if (op.amount > 10000 && op.amount % 1000 === 0) {
      isSuspicious = true;
      suspicionReason = 'Похоже на аналитику';
    }

    return { ...op, isSuspicious, suspicionReason };
  });

  const seen = new Set();
  const finalOps = validatedOperations.filter(op => {
    const key = `${op.name}|${op.amount}|${op.date.slice(0, 10)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return { operations: finalOps, suggestedBank };
}