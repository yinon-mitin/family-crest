// Набор картинок для простого режима «Пустой щит». Это цифровая версия набора заготовок
// в аналоговом упражнении: клиент выбирает из предложенного то, что хочет положить на свой щит.
// Набор нарочно небольшой (около 75 картинок, 1–2 экрана), без категорий и подписей,
// чтобы выбор был быстрым и «импульсивным», а не рациональным.
//
// Порядок в списке — это порядок на экране. Темы перемешаны вручную, чтобы не было видимых групп.
// Ведущий может менять список: каждая строка — id значка из src/data/catalog.ts
// (тест проверяет, что такой символ есть в каталоге и что повторов нет).
// Весь каталог остаётся доступен в полном редакторе.

export const SIMPLE_SET: string[] = [
  'lion', 'house', 'oak', 'stethoscope', 'owl', 'sun', 'key', 'open-book',
  'wolf-head', 'hearts', 'mountains', 'hammer-nails', 'dove', 'tree-roots', 'crown', 'musical-notes',
  'bear-head', 'water-drop', 'bridge', 'palette', 'horse-head', 'flame', 'anchor', 'cat',
  'rose', 'hand', 'microscope', 'eagle-head', 'waves', 'lighthouse', 'wheat', 'fox-head',
  'cook', 'infinity', 'butterfly', 'pine-tree', 'ship-wheel', 'sitting-dog', 'moon-bats', 'ladder',
  'brain', 'turtle', 'sprout', 'scales', 'bee', 'compass', 'teacher', 'snake',
  'family-tree', 'coins', 'dolphin', 'candle-flame', 'globe', 'stag-head', 'lotus', 'gears',
  'rabbit-head', 'hourglass', 'paint-brush', 'elephant-head', 'island', 'shaking-hands', 'dragon-head', 'road',
  'laptop', 'swan', 'clover', 'chest', 'farmer', 'unicorn', 'lightning-storm', 'fireplace',
  'airplane', 'whale-tail', 'knot', 'theater-curtains',
];
