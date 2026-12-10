import type { Achievement, Build, EngineSpec, FinishSpec, GameSave, Pair, PartCategory, PartSpec, Performance, Tune } from './types'

// Unobserved prices, ratios, rewards and simulation coefficients are local game balance.
// HACHI is free, OUTLAW costs 28,000 and SHOGUN costs 7,500,000; no paid passes are used.
// Catalogue RPM becomes the local stock limiter. `fuel` is an explicit diesel flag when labeled;
// unlabelled models use a local petrol profile, marked separately from observed catalogue data.
export const ENGINES: EngineSpec[] = [
  { id: 'hachi', name: 'HACHI', code: '4A-G16', layout: 'I4', cylinders: 4, banks: 1, rotors: 0, displacement: '1.6L', hp: 130, redline: 7800, price: 0, fuel: 'petrol', bike: false, induction: 'na' },
  { id: 'kaze', name: 'KAZE', code: 'B-VT18', layout: 'I4', cylinders: 4, banks: 1, rotors: 0, displacement: '1.8L', hp: 195, redline: 8400, price: 4000, fuel: 'petrol', bike: false, induction: 'na' },
  { id: 'tora', name: 'TORA', code: '1K-TD', layout: 'I4', cylinders: 4, banks: 1, rotors: 0, displacement: '3.0L', hp: 125, redline: 4400, price: 5500, fuel: 'diesel', fuelExplicit: true, bike: false, induction: 'turbo' },
  { id: 'sora', name: 'SORA', code: '20-DET', layout: 'I4', cylinders: 4, banks: 1, rotors: 0, displacement: '2.0L', hp: 220, redline: 7200, price: 9000, fuel: 'petrol', bike: false, induction: 'turbo' },
  { id: 'tsubame', name: 'TSUBAME', code: 'K-20R', layout: 'I4', cylinders: 4, banks: 1, rotors: 0, displacement: '2.0L', hp: 220, redline: 8600, price: 14000, fuel: 'petrol', bike: false, induction: 'na' },
  { id: 'kuma', name: 'KUMA', code: 'TD-42', layout: 'I6', cylinders: 6, banks: 1, rotors: 0, displacement: '4.2L', hp: 125, redline: 4200, price: 18000, fuel: 'diesel', fuelExplicit: true, bike: false, induction: 'na' },
  { id: 'outlaw', name: 'OUTLAW', code: 'LS-62', layout: 'V8', cylinders: 8, banks: 2, rotors: 0, displacement: '6.2L', hp: 430, redline: 6600, price: 28000, fuel: 'petrol', bike: false, induction: 'na' },
  { id: 'raijin', name: 'RAIJIN', code: 'EB-20T', layout: 'FLAT-4', cylinders: 4, banks: 2, rotors: 0, displacement: '2.0L', hp: 280, redline: 7800, price: 30000, fuel: 'petrol', bike: false, induction: 'turbo' },
  { id: 'ichi', name: 'ICHI', code: '8C-1R', layout: '1-ROTOR', cylinders: 0, banks: 0, rotors: 1, displacement: '0.8L', hp: 150, redline: 9200, price: 32000, fuel: 'petrol', bike: false, induction: 'na' },
  { id: 'mudking', name: 'MUDKING', code: 'MX-450', layout: 'SINGLE', cylinders: 1, banks: 1, rotors: 0, displacement: '450cc', hp: 60, redline: 11500, price: 40000, fuel: 'petrol', bike: true, induction: 'na' },
  { id: 'stagger', name: 'STAGGER', code: 'VR-32', layout: 'VR6', cylinders: 6, banks: 2, rotors: 0, displacement: '3.2L', hp: 240, redline: 6800, price: 50000, fuel: 'petrol', bike: false, induction: 'na' },
  { id: 'ringding', name: 'RING-DING', code: '2T-250', layout: '2T', cylinders: 1, banks: 1, rotors: 0, displacement: '250cc', hp: 50, redline: 9500, price: 60000, fuel: 'petrol', bike: true, induction: 'na' },
  { id: 'hayato', name: 'HAYATO', code: '4G-63R', layout: 'I4', cylinders: 4, banks: 1, rotors: 0, displacement: '2.0L', hp: 280, redline: 7500, price: 90000, fuel: 'petrol', bike: false, induction: 'turbo' },
  { id: 'ishi', name: 'ISHI', code: '4J-CR', layout: 'I4', cylinders: 4, banks: 1, rotors: 0, displacement: '3.0L', hp: 175, redline: 4500, price: 100000, fuel: 'diesel', fuelExplicit: true, bike: false, induction: 'turbo' },
  { id: 'bandit', name: 'BANDIT', code: 'CY-50', layout: 'V8', cylinders: 8, banks: 2, rotors: 0, displacement: '5.0L', hp: 460, redline: 7500, price: 100000, fuel: 'petrol', bike: false, induction: 'na' },
  { id: 'highwayman', name: 'HIGHWAYMAN', code: 'HW-1800', layout: 'V-TWIN', cylinders: 2, banks: 2, rotors: 0, displacement: '1.8L', hp: 95, redline: 5500, price: 120000, fuel: 'petrol', bike: true, induction: 'na' },
  { id: 'hauler', name: 'HAULER', code: '6B-12V', layout: 'I6', cylinders: 6, banks: 1, rotors: 0, displacement: '5.9L', hp: 215, redline: 3200, price: 130000, fuel: 'diesel', fuelExplicit: true, bike: false, induction: 'turbo' },
  { id: 'ryusei', name: 'RYŪSEI', code: '13R-TT', layout: '2-ROTOR', cylinders: 0, banks: 0, rotors: 2, displacement: '1.3L', hp: 280, redline: 8500, price: 150000, fuel: 'petrol', bike: false, induction: 'twin' },
  { id: 'arashi', name: 'ARASHI', code: 'JZ-25TT', layout: 'I6', cylinders: 6, banks: 1, rotors: 0, displacement: '2.5L', hp: 276, redline: 7200, price: 190000, fuel: 'petrol', bike: false, induction: 'twin' },
  { id: 'yama', name: 'YAMA', code: '1H-FT', layout: 'I6', cylinders: 6, banks: 1, rotors: 0, displacement: '4.2L', hp: 200, redline: 4200, price: 200000, fuel: 'diesel', fuelExplicit: true, bike: false, induction: 'turbo' },
  { id: 'kumo', name: 'KUMO', code: 'R26-TT', layout: 'I6', cylinders: 6, banks: 1, rotors: 0, displacement: '2.6L', hp: 280, redline: 8000, price: 260000, fuel: 'petrol', bike: false, induction: 'twin' },
  { id: 'longhorn', name: 'LONGHORN', code: '73-TD', layout: 'V8', cylinders: 8, banks: 2, rotors: 0, displacement: '7.3L', hp: 275, redline: 3300, price: 300000, fuel: 'diesel', fuelExplicit: true, bike: false, induction: 'turbo' },
  { id: 'quintet', name: 'QUINTET', code: '5T-25', layout: 'I5', cylinders: 5, banks: 1, rotors: 0, displacement: '2.5L', hp: 400, redline: 7000, price: 350000, fuel: 'petrol', bike: false, induction: 'turbo' },
  { id: 'tsunami', name: 'TSUNAMI', code: 'JZ-30', layout: 'I6', cylinders: 6, banks: 1, rotors: 0, displacement: '3.0L', hp: 330, redline: 7200, price: 400000, fuel: 'petrol', bike: false, induction: 'turbo' },
  { id: 'shiden', name: 'SHIDEN', code: 'SR-1000', layout: 'I4', cylinders: 4, banks: 1, rotors: 0, displacement: '1.0L', hp: 200, redline: 14000, price: 400000, fuel: 'petrol', bike: true, induction: 'na' },
  { id: 'widowmaker', name: 'WIDOWMAKER', code: 'LS-70', layout: 'V8', cylinders: 8, banks: 2, rotors: 0, displacement: '7.0L', hp: 505, redline: 7000, price: 500000, fuel: 'petrol', bike: false, induction: 'na' },
  { id: 'goryu', name: 'GORYŪ', code: 'V45-TT', layout: 'V8', cylinders: 8, banks: 2, rotors: 0, displacement: '4.5L', hp: 290, redline: 4200, price: 650000, fuel: 'diesel', fuelExplicit: true, bike: false, induction: 'twin' },
  { id: 'oni', name: 'ONI', code: 'V38-TT', layout: 'V6', cylinders: 6, banks: 2, rotors: 0, displacement: '3.8L', hp: 480, redline: 7100, price: 850000, fuel: 'petrol', bike: false, induction: 'twin' },
  { id: 'sturm', name: 'STURM', code: 'S-50V', layout: 'V10', cylinders: 10, banks: 2, rotors: 0, displacement: '5.0L', hp: 507, redline: 8250, price: 1200000, fuel: 'petrol', bike: false, induction: 'na' },
  { id: 'tenshi', name: 'TENSHI', code: '1L-V10', layout: 'V10', cylinders: 10, banks: 2, rotors: 0, displacement: '4.8L', hp: 552, redline: 9000, price: 1500000, fuel: 'petrol', bike: false, induction: 'na' },
  { id: 'taiko', name: 'TAIKO', code: '6W-TD', layout: 'I6', cylinders: 6, banks: 1, rotors: 0, displacement: '15.7L', hp: 520, redline: 2300, price: 2000000, fuel: 'diesel', fuelExplicit: true, bike: false, induction: 'turbo' },
  { id: 'kaiju', name: 'KAIJU', code: 'R20-X', layout: '3-ROTOR', cylinders: 0, banks: 0, rotors: 3, displacement: '2.0L', hp: 520, redline: 9000, price: 3000000, fuel: 'petrol', bike: false, induction: 'turbo' },
  { id: 'oroshi', name: 'OROSHI', code: 'V10-84', layout: 'V10', cylinders: 10, banks: 2, rotors: 0, displacement: '8.4L', hp: 600, redline: 6250, price: 3500000, fuel: 'petrol', bike: false, induction: 'na' },
  { id: 'shinku', name: 'SHINKU', code: 'R26-4', layout: '4-ROTOR', cylinders: 0, banks: 0, rotors: 4, displacement: '2.6L', hp: 700, redline: 9500, price: 5000000, fuel: 'petrol', bike: false, induction: 'na' },
  { id: 'sovereign', name: 'SOVEREIGN', code: 'W16-80', layout: 'W16', cylinders: 16, banks: 4, rotors: 0, displacement: '8.0L', hp: 1200, redline: 6800, price: 10000000, fuel: 'petrol', bike: false, induction: 'quad' },
  { id: 'shogun', name: 'SHOGUN', code: '1G-V12', layout: 'V12', cylinders: 12, banks: 2, rotors: 0, displacement: '?', hp: 620, redline: 9000, price: 7500000, fuel: 'petrol', bike: false, induction: 'na' },
]

export const CATEGORIES: PartCategory[] = [
  {
    id: 'induction', name: ['Наддув', 'Induction'], parts: [
      { id: 'stock', name: ['Заводская схема', 'Factory induction'], description: ['Сохраняет штатный впуск и наддув выбранного двигателя.', 'Keeps the selected engine’s factory intake and turbo layout.'], price: 0 },
      { id: 'na', name: ['Атмосферный впуск', 'Naturally aspirated'], description: ['Без турбин. Активирует воздушный фильтр и индивидуальные дроссели.', 'Removes the turbos. Activates airbox and individual throttle body upgrades.'], price: 180, induction: 'na' },
      { id: 'single', name: ['Одна турбина', 'Single turbo'], description: ['Одна турбина. Мощность зависит от давления, подачи топлива и прочности деталей.', 'One turbo. Power depends on boost, fuel delivery and internal strength.'], price: 650, induction: 'turbo' },
      { id: 'twin', name: ['Две турбины', 'Twin turbo'], description: ['Две турбины с меньшим потолком давления и более ранним подхватом.', 'Two turbos with a lower pressure ceiling and earlier spool.'], price: 1250, induction: 'twin', boostCap: -0.15 },
      { id: 'compound', name: ['Двухступенчатый наддув', 'Compound turbo'], description: ['Турбины низкого и высокого давления. Нужны усиленные внутренние детали и охлаждение.', 'Low- and high-pressure turbos. Requires stronger internals and cooling.'], price: 3200, induction: 'compound', boostCap: 1.7 },
    ],
  },
  {
    id: 'turbo', name: ['Размер турбины', 'Turbo size'], parts: [
      { id: 'stock', name: ['Штатная турбина', 'Factory turbo'], description: ['Штатный размер. Не действует на атмосферном двигателе.', 'Factory sizing. Inactive on naturally aspirated engines.'], price: 0, boostCap: 1.5 },
      { id: '44mm', name: ['44 мм Quick-spool', '44mm Quick-spool'], description: ['Быстрый подхват; потолок давления 1,2 бар.', 'Quick spool; 1.2 bar pressure ceiling.'], price: 230, boostCap: 1.2 },
      { id: '50mm', name: ['50 мм OEM-spec', '50mm OEM-spec'], description: ['Средний размер; потолок давления 1,5 бар.', 'Balanced sizing; 1.5 bar pressure ceiling.'], price: 320, boostCap: 1.5 },
      { id: '56mm', name: ['56 мм Sport', '56mm Sport'], description: ['Больше воздуха; потолок давления 1,85 бар.', 'More airflow; 1.85 bar pressure ceiling.'], price: 480, boostCap: 1.85 },
      { id: '62mm', name: ['Турбина 62 мм', '62mm turbo'], description: ['Потолок давления 2,15 бар; для усиленного двигателя.', '2.15 bar pressure ceiling; suited to reinforced engines.'], price: 680, boostCap: 2.15 },
      { id: '70mm', name: ['Турбина 70 мм', '70mm turbo'], description: ['Потолок давления 2,5 бар; требует достаточной подачи топлива.', '2.5 bar pressure ceiling; needs enough fuel delivery.'], price: 950, boostCap: 2.5 },
      { id: '80mm', name: ['80 мм Monster', '80mm Monster'], description: ['Потолок давления 2,9 бар до поправок на схему наддува.', '2.9 bar pressure ceiling before induction layout adjustments.'], price: 1450, boostCap: 2.9 },
      { id: '88mm', name: ['Турбина 88 мм', '88mm turbo'], description: ['Потолок давления 3,4 бар; запас для гоночной сборки.', '3.4 bar pressure ceiling for a race build.'], price: 2100, boostCap: 3.4 },
      { id: '100mm', name: ['Турбина 100 мм', '100mm turbo'], description: ['Потолок давления 4,1 бар. Проверьте прочность и охлаждение.', '4.1 bar pressure ceiling. Check internal strength and cooling.'], price: 3200, boostCap: 4.1 },
    ],
  },
  {
    id: 'intercooler', name: ['Интеркулер', 'Intercooler'], parts: [
      { id: 'stock', name: ['Штатный интеркулер', 'Stock intercooler'], description: ['Небольшой сердечник для штатного наддува.', 'A small core for factory boost.'], price: 0 },
      { id: 'front', name: ['Фронтальный', 'Front-mount'], description: ['Охлаждает впускной воздух; +4% мощности под наддувом.', 'Cools intake air; +4% power under boost.'], price: 220, power: 1.04, cooling: 0.08 },
      { id: 'race', name: ['Гоночный сердечник', 'Race core'], description: ['Толстый сердечник; +8% мощности под наддувом.', 'A thicker core; +8% power under boost.'], price: 430, power: 1.08, cooling: 0.16 },
      { id: 'water', name: ['Водяной интеркулер', 'Water-to-air'], description: ['Жидкостное охлаждение впуска; +12% мощности под наддувом.', 'Liquid intake cooling; +12% power under boost.'], price: 850, power: 1.12, cooling: 0.25 },
    ],
  },
  {
    id: 'intake', name: ['Впуск', 'Intake'], parts: [
      { id: 'stock', name: ['Штатный воздушный фильтр', 'Stock airbox'], description: ['Заводской корпус фильтра. Улучшения этой категории работают только без наддува.', 'Factory airbox. Upgrades in this category work only without boost.'], price: 0 },
      { id: 'cold', name: ['Холодный впуск', 'Cold air intake'], description: ['+2,5% мощности атмосферного двигателя.', '+2.5% power on naturally aspirated engines.'], price: 90, power: 1.025 },
      { id: 'itb', name: ['Индивидуальные дроссели', 'Individual throttle bodies'], description: ['Отдельный дроссель на цилиндр; +7% мощности без наддува.', 'One throttle per cylinder; +7% power without boost.'], price: 480, power: 1.07, sound: 1.12 },
    ],
  },
  {
    id: 'throttle', name: ['Дроссель', 'Throttle body'], parts: [
      { id: 'stock', name: ['Штатный дроссель', 'Stock throttle body'], description: ['Заводская дроссельная заслонка.', 'Factory throttle plate.'], price: 0 },
      { id: '70mm', name: ['Увеличенный 70 мм', 'Big-bore 70mm'], description: ['Большая заслонка; +1,5% мощности.', 'Larger throttle plate; +1.5% power.'], price: 110, power: 1.015 },
      { id: '90mm', name: ['Гоночный 90 мм', 'Race 90mm'], description: ['Большое проходное сечение; +3% мощности.', 'A larger bore; +3% power.'], price: 250, power: 1.03 },
    ],
  },
  {
    id: 'head', name: ['Головка блока', 'Cylinder head'], parts: [
      { id: 'stock', name: ['Штатная головка', 'Stock head'], description: ['Заводские каналы и камеры сгорания.', 'Factory ports and combustion chambers.'], price: 0 },
      { id: 'ported', name: ['Обработка каналов', 'Ported & polished'], description: ['Улучшенный поток воздуха; +5% мощности.', 'Improved airflow; +5% power.'], price: 360, power: 1.05 },
      { id: 'cnc', name: ['Гоночная CNC-головка', 'CNC race head'], description: ['Обработанные на станке каналы; +10% мощности и +300 об/мин.', 'Machined ports; +10% power and +300 rpm.'], price: 950, power: 1.1, rpm: 300 },
    ],
  },
  {
    id: 'cams', name: ['Распредвалы', 'Camshafts'], parts: [
      { id: 'stock', name: ['Штатные распредвалы', 'Stock cams'], description: ['Ровный холостой ход и заводские фазы.', 'Smooth idle and factory valve timing.'], price: 0 },
      { id: 'street', name: ['Дорожные распредвалы', 'Street cams'], description: ['Увеличенный подъём; +7% мощности и +150 об/мин.', 'More lift; +7% power and +150 rpm.'], price: 210, power: 1.07, rpm: 150 },
      { id: 'race', name: ['Гоночные распредвалы', 'Race cams'], description: ['Широкие фазы; +15% мощности и +300 об/мин, неровный холостой ход.', 'Longer duration; +15% power and +300 rpm, with a lumpy idle.'], price: 620, power: 1.15, rpm: 300, sound: 1.08 },
    ],
  },
  {
    id: 'valvetrain', name: ['Клапанный механизм', 'Valvetrain'], parts: [
      { id: 'stock', name: ['Штатные пружины', 'Stock springs'], description: ['Безопасны до заводского предела оборотов.', 'Rated for the factory rpm limit.'], price: 0 },
      { id: 'uprated', name: ['Усиленные пружины', 'Uprated springs'], description: ['+400 об/мин до зависания клапанов.', '+400 rpm before valve float.'], price: 180, rpm: 400 },
      { id: 'titanium', name: ['Титановый клапанный механизм', 'Titanium race valvetrain'], description: ['Титановые клапаны и тарелки; +800 об/мин.', 'Titanium valves and retainers; +800 rpm.'], price: 560, rpm: 800 },
    ],
  },
  {
    id: 'pistons', name: ['Поршни', 'Pistons'], parts: [
      { id: 'stock', name: ['Литые поршни', 'Cast pistons'], description: ['Заводские поршни с небольшим запасом под наддув.', 'Factory pistons with limited boost headroom.'], price: 0 },
      { id: 'highcomp', name: ['Кованые 12,5:1', 'Forged high-comp 12.5:1'], description: ['+6% мощности без наддува; небольшой прирост прочности.', '+6% power without boost; a small increase in strength.'], price: 390, power: 1.06, strength: 0.1 },
      { id: 'lowcomp', name: ['Кованые 8,8:1', 'Forged low-comp 8.8:1'], description: ['+0,55 бар к стойкости; на 2% меньше мощности без наддува.', '+0.55 bar tolerance; 2% less power without boost.'], price: 480, power: 0.98, strength: 0.55 },
      { id: 'billet', name: ['Гоночные поршни из заготовки', 'Billet race pistons'], description: ['+0,85 бар к стойкости внутренних деталей.', '+0.85 bar internal boost tolerance.'], price: 1050, strength: 0.85 },
    ],
  },
  {
    id: 'rods', name: ['Шатуны', 'Connecting rods'], parts: [
      { id: 'stock', name: ['Литые шатуны', 'Cast rods'], description: ['Заводская прочность и допустимые обороты.', 'Factory strength and rpm rating.'], price: 0 },
      { id: 'forged', name: ['Кованые H-beam', 'Forged H-beam'], description: ['+300 об/мин и +0,35 бар к стойкости.', '+300 rpm and +0.35 bar tolerance.'], price: 310, strength: 0.35, rpm: 300 },
      { id: 'billet', name: ['I-beam из заготовки', 'Billet I-beam'], description: ['+550 об/мин и +0,6 бар к стойкости.', '+550 rpm and +0.6 bar tolerance.'], price: 640, strength: 0.6, rpm: 550 },
      { id: 'titanium', name: ['Титановые шатуны', 'Titanium rods'], description: ['+800 об/мин и +0,8 бар к стойкости.', '+800 rpm and +0.8 bar tolerance.'], price: 1150, strength: 0.8, rpm: 800 },
    ],
  },
  {
    id: 'crank', name: ['Коленвал', 'Crankshaft'], parts: [
      { id: 'stock', name: ['Литой коленвал', 'Cast crank'], description: ['Штатный ход поршня и заводские противовесы.', 'Factory stroke and counterweights.'], price: 0 },
      { id: 'forged', name: ['Кованый коленвал', 'Forged crank'], description: ['Усиленные опоры; +250 об/мин.', 'Stronger bearing support; +250 rpm.'], price: 380, rpm: 250 },
      { id: 'billet', name: ['Облегчённый коленвал', 'Billet knife-edge'], description: ['Облегчённые противовесы; +450 об/мин и быстрее переключения.', 'Trimmed counterweights; +450 rpm and quicker shifts.'], price: 730, rpm: 450, shiftTime: 0.96 },
      { id: 'stroker', name: ['Длинноходный коленвал', 'Stroker crank'], description: ['+12% момента; безопасный предел ниже на 350 об/мин.', '+12% torque; safe limit reduced by 350 rpm.'], price: 1200, rpm: -350 },
    ],
  },
  {
    id: 'block', name: ['Блок цилиндров', 'Block'], parts: [
      { id: 'stock', name: ['Штатный блок', 'Stock block'], description: ['Заводская отливка и прокладка головки.', 'Factory casting and head gasket.'], price: 0 },
      { id: 'closed', name: ['Закрытый блок с гильзами', 'Closed-deck + sleeves'], description: ['+0,45 бар к стойкости наддува.', '+0.45 bar boost tolerance.'], price: 720, strength: 0.45 },
      { id: 'billet', name: ['Блок из цельной заготовки', 'Billet block'], description: ['+0,9 бар к стойкости и немного лучше теплоотвод.', '+0.9 bar boost tolerance and improved heat rejection.'], price: 1850, strength: 0.9, cooling: 0.05 },
    ],
  },
  {
    id: 'fuelSystem', name: ['Топливная система', 'Fuel system'], parts: [
      { id: 'stock', name: ['Штатный насос и форсунки', 'Stock fuel system'], description: ['Подача топлива ограничивает мощность форсированной сборки.', 'Fuel delivery limits the power of an upgraded build.'], price: 0 },
      { id: '550', name: ['Форсунки 550 + насос', '550cc + pump'], description: ['Подача топлива примерно для 1,8 штатной мощности.', 'Fuel delivery for about 1.8 times factory power.'], price: 140 },
      { id: '1000', name: ['Форсунки 1000 + два насоса', '1000cc + twin pumps'], description: ['Подача топлива примерно для 2,7 штатной мощности.', 'Fuel delivery for about 2.7 times factory power.'], price: 390 },
      { id: 'flex', name: ['Топливная система E85', 'E85 flex fuel'], description: ['Большой запас подачи для гоночной сборки; улучшает охлаждение.', 'High fuel flow for a race build; improves cooling.'], price: 900, cooling: 0.08 },
    ],
  },
  {
    id: 'fuelType', name: ['Топливо и подача', 'Fuel and delivery map'], parts: [
      { id: 'stock', name: ['Заводское топливо', 'Factory fuel'], description: ['Бензин Pump 91 или штатное дизельное топливо, в зависимости от двигателя.', 'Pump 91 petrol or factory diesel fuel, depending on the engine.'], price: 0 },
      { id: 'premium', name: ['Бензин Premium 98', 'Premium 98'], description: ['Улучшенное охлаждение бензинового двигателя. Для дизеля не применяется.', 'Improves petrol engine cooling. Inactive on diesels.'], price: 60, cooling: 0.03 },
      { id: 'race', name: ['Гоночное топливо C16', 'Race fuel (C16)'], description: ['+2% мощности бензинового двигателя и лучше охлаждение.', '+2% petrol engine power and improved cooling.'], price: 190, power: 1.02, cooling: 0.06 },
      { id: 'methanol', name: ['Метанол M1', 'Methanol (M1)'], description: ['+5% мощности бензинового двигателя; требует на 25% больше подачи.', '+5% petrol engine power; needs 25% more fuel delivery.'], price: 420, power: 1.05, cooling: 0.14 },
      { id: 'coal', name: ['Дизельная карта Rolling Coal', 'Rolling Coal diesel map'], description: ['Только для дизеля: +8% мощности, больше топлива и тепла.', 'Diesel only: +8% power, more fuel and heat.'], price: 350, power: 1.08, cooling: -0.08, sound: 1.1 },
    ],
  },
  {
    id: 'ecu', name: ['ЭБУ', 'ECU'], parts: [
      { id: 'stock', name: ['Штатный ЭБУ', 'Stock ECU'], description: ['Заводская калибровка. Карты по оборотам не применяются.', 'Factory calibration. RPM maps are inactive.'], price: 0 },
      { id: 'flash', name: ['Перепрошивка', 'Flash tune'], description: ['+4% мощности и +150 об/мин.', '+4% power and +150 rpm.'], price: 140, power: 1.04, rpm: 150 },
      { id: 'standalone', name: ['Независимый ЭБУ', 'Standalone ECU'], description: ['+7% мощности. Применяет карты наддува и зажигания по оборотам.', '+7% power. Applies boost and ignition maps by rpm.'], price: 620, power: 1.07 },
      { id: 'motorsport', name: ['Гоночный ЭБУ', 'Motorsport ECU'], description: ['+10% мощности; карты по оборотам и улучшенное охлаждение.', '+10% power; RPM maps and improved cooling.'], price: 1200, power: 1.1, cooling: 0.04 },
    ],
  },
  {
    id: 'radiator', name: ['Радиатор', 'Radiator'], parts: [
      { id: 'stock', name: ['Штатный радиатор', 'Stock radiator'], description: ['Теплоотвод для заводской мощности.', 'Heat rejection for factory power.'], price: 0 },
      { id: 'aluminium', name: ['Алюминиевый радиатор', 'Aluminium radiator'], description: ['+30% к базовому теплоотводу.', '+30% base heat rejection.'], price: 110, cooling: 0.3 },
      { id: 'race', name: ['Радиатор с двумя вентиляторами', 'Race radiator + twin fans'], description: ['+75% к базовому теплоотводу.', '+75% base heat rejection.'], price: 340, cooling: 0.75 },
      { id: 'motorsport', name: ['Гоночная система охлаждения', 'Motorsport cooling'], description: ['+135% к базовому теплоотводу для длительной нагрузки.', '+135% base heat rejection for sustained load.'], price: 780, cooling: 1.35 },
    ],
  },
  {
    id: 'oilCooler', name: ['Охлаждение масла', 'Oil cooler'], parts: [
      { id: 'stock', name: ['Без масляного радиатора', 'No oil cooler'], description: ['Штатная система смазки без дополнительного охлаждения.', 'Factory lubrication with no additional cooler.'], price: 0 },
      { id: 'cooler', name: ['Масляный радиатор', 'Oil cooler'], description: ['Дополнительное охлаждение масла под нагрузкой.', 'Extra oil cooling under load.'], price: 170, cooling: 0.15 },
      { id: 'race', name: ['Радиатор и поддон с перегородками', 'Race cooler + baffled pan'], description: ['Улучшенное охлаждение масла при высоких оборотах.', 'Improved oil cooling at high rpm.'], price: 440, cooling: 0.35 },
    ],
  },
  {
    id: 'exhaust', name: ['Выпуск', 'Exhaust'], parts: [
      { id: 'stock', name: ['Штатный выпуск', 'Stock exhaust'], description: ['Тихая заводская выпускная система.', 'Quiet factory exhaust system.'], price: 0, sound: 0.7 },
      { id: 'catback', name: ['Cat-back', 'Cat-back'], description: ['+2% мощности и более низкий звук.', '+2% power and a deeper tone.'], price: 110, power: 1.02, sound: 0.9 },
      { id: 'straight', name: ['Прямая труба', 'Straight pipe'], description: ['+4% мощности и более громкий выпуск.', '+4% power and a louder exhaust.'], price: 270, power: 1.04, sound: 1.2 },
      { id: 'titanium', name: ['Титановый гоночный выпуск', 'Titanium race exhaust'], description: ['+6% мощности и открытый звук выпуска.', '+6% power and an open exhaust tone.'], price: 680, power: 1.06, sound: 1.3 },
    ],
  },
  {
    id: 'muffler', name: ['Глушитель', 'Muffler'], parts: [
      { id: 'stock', name: ['Штатный глушитель', 'Stock muffler'], description: ['Приглушает звук выпуска.', 'Softens the exhaust sound.'], price: 0, sound: 0.65 },
      { id: 'resonator', name: ['Без резонатора', 'Resonator delete'], description: ['Более резкий звук без прироста мощности.', 'A raspier tone with no power gain.'], price: 70, sound: 0.9 },
      { id: 'straight', name: ['Прямоточный глушитель', 'Straight-through muffler'], description: ['Более низкий звук и +1% мощности.', 'A deeper tone and +1% power.'], price: 160, power: 1.01, sound: 1.1 },
      { id: 'delete', name: ['Без глушителя', 'Muffler delete'], description: ['Открытый выпуск; +1,5% мощности и громче на холостом ходу.', 'Open exhaust; +1.5% power and a louder idle.'], price: 240, power: 1.015, sound: 1.35 },
    ],
  },
  {
    id: 'bov', name: ['Перепускной клапан', 'Blow-off valve'], parts: [
      { id: 'stock', name: ['Рециркуляционный клапан', 'Recirculating valve'], description: ['Возвращает воздух во впуск с тихим сбросом.', 'Returns air to the intake with a quiet release.'], price: 0, sound: 0.45 },
      { id: 'atmospheric', name: ['Атмосферный BOV', 'Atmospheric BOV'], description: ['Слышимый сброс воздуха при переключении под наддувом.', 'An audible air release when shifting under boost.'], price: 130, sound: 0.9 },
      { id: 'dual', name: ['Двухканальный гоночный BOV', 'Dual-port race BOV'], description: ['Более громкий сброс воздуха. Мощность не меняется.', 'A louder air release. Does not change power.'], price: 240, sound: 1.3 },
      { id: 'flutter', name: ['Без BOV: флаттер', 'BOV delete (flutter)'], description: ['Пульсирующий звук при сбросе газа под наддувом.', 'A pulsing flutter when lifting off under boost.'], price: 290, sound: 1.15 },
    ],
  },
  {
    id: 'wastegate', name: ['Вестгейт', 'Wastegate'], parts: [
      { id: 'stock', name: ['Внутренний вестгейт', 'Internal wastegate'], description: ['Регулирует давление в корпусе турбины.', 'Controls boost inside the turbine housing.'], price: 0, sound: 0.5 },
      { id: 'external', name: ['Внешний с возвратом', 'External gate (plumbed back)'], description: ['+0,1 бар к потолку давления.', '+0.1 bar pressure ceiling.'], price: 240, boostCap: 0.1, sound: 0.7 },
      { id: 'screamer', name: ['Отдельный атмосферный выход', 'Screamer pipe'], description: ['+0,1 бар к потолку; громкий отдельный выпуск на наддуве.', '+0.1 bar ceiling; a loud separate exhaust under boost.'], price: 390, boostCap: 0.1, sound: 1.35 },
    ],
  },
  {
    id: 'gearbox', name: ['Коробка передач', 'Gearbox'], parts: [
      { id: 'stock', name: ['Штатная 6-ступенчатая', 'Stock 6-speed'], description: ['Шесть передач; переключение за 320 мс.', 'Six gears; 320 ms shifts.'], price: 0, gears: 6, shiftTime: 0.32 },
      { id: 'drag3', name: ['Дрэговая 3-ступенчатая АКПП', 'Drag 3-speed auto'], description: ['Три длинные передачи; переключение за 380 мс.', 'Three long gears; 380 ms shifts.'], price: 520, gears: 3, shiftTime: 0.38 },
      { id: 'race4', name: ['Гоночная 4-ступенчатая', 'Race 4-speed'], description: ['Четыре передачи с большими разрывами; переключение за 150 мс.', 'Four widely spaced gears; 150 ms shifts.'], price: 430, gears: 4, shiftTime: 0.15 },
      { id: 'dct7', name: ['7-ступенчатая с двумя сцеплениями', '7-speed dual-clutch'], description: ['Семь передач; переключение за 70 мс.', 'Seven gears; 70 ms shifts.'], price: 1270, gears: 7, shiftTime: 0.07 },
      { id: 'auto8', name: ['8-ступенчатая АКПП', '8-speed automatic'], description: ['Восемь передач с гидротрансформатором; переключение за 110 мс.', 'Eight gears with a torque converter; 110 ms shifts.'], price: 1850, gears: 8, shiftTime: 0.11 },
    ],
  },
  {
    id: 'clutch', name: ['Сцепление', 'Clutch'], parts: [
      { id: 'stock', name: ['Органическое сцепление', 'Organic clutch'], description: ['Плавное схватывание и штатное время переключения.', 'Smooth engagement and factory shift response.'], price: 0 },
      { id: 'stage2', name: ['Сцепление Stage 2', 'Stage 2 clutch'], description: ['Усиленное сцепление; на 6% короче переключения.', 'A stronger clutch; 6% shorter shifts.'], price: 220, shiftTime: 0.94 },
      { id: 'twin', name: ['Двухдисковое гоночное сцепление', 'Twin-plate race clutch'], description: ['Более быстрое схватывание; на 16% короче переключения.', 'Faster engagement; 16% shorter shifts.'], price: 610, shiftTime: 0.84 },
    ],
  },
  {
    id: 'flywheel', name: ['Маховик', 'Flywheel'], parts: [
      { id: 'stock', name: ['Штатный маховик', 'Stock flywheel'], description: ['Тяжёлый заводской маховик с плавным откликом.', 'A heavy factory flywheel with smooth response.'], price: 0 },
      { id: 'chromoly', name: ['Облегчённый хромомолибденовый', 'Lightweight chromoly'], description: ['Меньше вращающейся массы; на 12% короче переключения.', 'Less rotating mass; 12% shorter shifts.'], price: 140, shiftTime: 0.88 },
      { id: 'aluminium', name: ['Сверхлёгкий алюминиевый', 'Ultralight aluminium'], description: ['Быстро меняет обороты; на 22% короче переключения.', 'Quicker rpm changes; 22% shorter shifts.'], price: 380, shiftTime: 0.78 },
    ],
  },
]

export const FINISHES: FinishSpec[] = [
  { id: 'factory', name: ['Заводская', 'Factory'], color: '#a7adb3', price: 0 },
  { id: 'glossblack', name: ['Глянцевый чёрный', 'Gloss Black'], color: '#20242a', price: 1500 },
  { id: 'wrinkleblack', name: ['Текстурный чёрный', 'Wrinkle Black'], color: '#303235', price: 2000 },
  { id: 'red', name: ['Гоночный красный', 'Competition Red'], color: '#c93440', price: 2500 },
  { id: 'white', name: ['Гоночный белый', 'Championship White'], color: '#e9e5d8', price: 2500 },
  { id: 'titaniumgrey', name: ['Титановый серый', 'Titanium Grey'], color: '#858c96', price: 3000 },
  { id: 'blue', name: ['Анодированный синий', 'Anodized Blue'], color: '#357bc1', price: 4000 },
  { id: 'purple', name: ['Анодированный фиолетовый', 'Anodized Purple'], color: '#8a55bd', price: 4000 },
  { id: 'teal', name: ['Гоночный бирюзовый', 'Racing Teal'], color: '#278f8c', price: 5000 },
  { id: 'lime', name: ['Лаймовый зелёный', 'Lime Green'], color: '#8fbe3c', price: 5000 },
  { id: 'orange', name: ['Неоновый оранжевый', 'Neon Orange'], color: '#f17d31', price: 5000 },
  { id: 'pink', name: ['Яркий розовый', 'Hot Pink'], color: '#dc5796', price: 5000 },
  { id: 'anodizedgold', name: ['Анодированное золото', 'Anodized Gold'], color: '#bc9347', price: 6500 },
  { id: 'carbonblack', name: ['Угольный чёрный', 'Carbon Black'], color: '#232a30', price: 12000 },
  { id: 'chrome', name: ['Полированный хром', 'Polished Chrome'], color: '#d4dee4', price: 15000 },
  { id: 'burnttitanium', name: ['Побежалость титана', 'Burnt Titanium'], color: '#7c75b0', price: 20000 },
  { id: 'gold', name: ['Золото 24 карата', '24K Gold'], color: '#e4b747', price: 60000 },
  { id: 'aluminium', name: ['Шлифованный алюминий', 'Brushed Aluminium'], color: '#b9c4cb', price: 15000 },
  { id: 'candy', name: ['Красный Candy Apple', 'Candy Apple'], color: '#a52338', price: 22000 },
  { id: 'carbon', name: ['Углеволокно', 'Carbon Fiber'], color: '#354047', price: 25000 },
  { id: 'heated', name: ['Нагретый металл', 'Heated Metal'], color: '#a97954', price: 35000 },
  { id: 'chameleon', name: ['Хамелеон', 'Chameleon'], color: '#648d84', price: 80000 },
  // The reference uses a pass; this edition offers the finish for local currency.
  { id: 'iridescent', name: ['Переливающееся покрытие', 'Iridescent'], color: '#9c87c4', price: 100000 },
]

export const FINISH_TARGETS: { id: string; name: Pair }[] = [
  { id: 'cover', name: ['Клапанная крышка', 'Valve cover'] },
  { id: 'head', name: ['Головка блока', 'Cylinder head'] },
  { id: 'block', name: ['Блок цилиндров', 'Block'] },
  { id: 'intake', name: ['Впуск и ресивер', 'Intake / plenum'] },
  { id: 'turbo', name: ['Корпуса турбин', 'Turbo housings'] },
  { id: 'hoses', name: ['Шланги и магистрали', 'Hoses & lines'] },
  { id: 'accents', name: ['Дополнительные детали', 'Accents'] },
]

const FALLBACK_PART: PartSpec = {
  id: 'stock', name: ['Штатная деталь', 'Stock part'],
  description: ['Заводская конфигурация без дополнительных эффектов.', 'Factory configuration with no additional effects.'], price: 0,
}

export function getPart(categoryId: string, partId: string): PartSpec {
  const category = CATEGORIES.find(item => item.id === categoryId)
  return category?.parts.find(item => item.id === partId) ?? category?.parts[0] ?? FALLBACK_PART
}

export function defaultTune(engine: EngineSpec): Tune {
  return {
    boost: engine.induction === 'na' ? 0.7 : 0.55,
    fuel: engine.fuel === 'diesel' ? 18 : 12.8,
    timing: 0,
    limiter: engine.redline,
    idle: engine.bike ? 1400 : engine.fuel === 'diesel' ? 750 : engine.rotors > 0 ? 1100 : 950,
    finalDrive: 3.53,
    ratios: [3.54, 2.13, 1.52, 1.15, 0.92, 0.74],
    mapBoost: [100, 100, 100],
    mapTiming: [0, 0, 0],
  }
}

export function defaultBuild(engine: EngineSpec): Build {
  return {
    parts: Object.fromEntries(CATEGORIES.map(category => [category.id, 'stock'])),
    tune: defaultTune(engine),
    finishes: Object.fromEntries(FINISH_TARGETS.map(target => [target.id, 'factory'])),
    art: 'clean', health: 100, nos: 100,
  }
}

function finite(value: number | undefined, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback
}

function inductionOf(engine: EngineSpec, build: Build): string {
  return getPart('induction', build.parts?.induction).induction ?? engine.induction
}

export function estimate(engine: EngineSpec, build: Build): Performance {
  const pick = (category: string) => getPart(category, build.parts?.[category])
  const induction = inductionOf(engine, build)
  const boosted = induction !== 'na'
  const diesel = engine.fuel === 'diesel'
  const rotary = engine.rotors > 0
  const nativeBoost = engine.induction === 'na' ? 0 : 0.55
  const baseHp = finite(engine.hp, 130, 1, 20000)
  const baseRedline = finite(engine.redline, 7800, 1500, 20000)
  const tune = build.tune ?? defaultTune(engine)
  const ecu = pick('ecu')
  const mapped = ecu.id === 'standalone' || ecu.id === 'motorsport'
  let powerFactor = 1
  let rpmExtra = 0
  let coolingExtra = 0
  let strength = 0
  let shiftFactor = 1

  for (const category of CATEGORIES) {
    const part = pick(category.id)
    if (boosted && category.id === 'intake') continue
    if (!boosted && ['turbo', 'intercooler', 'bov', 'wastegate'].includes(category.id)) continue
    if (category.id === 'fuelType' && (diesel ? part.id !== 'coal' && part.id !== 'stock' : part.id === 'coal')) continue
    if (rotary && ['head', 'cams', 'valvetrain', 'pistons', 'rods', 'crank'].includes(category.id)) continue

    // Compression pistons improve NA power; a turbo does not receive that bonus or penalty.
    if (!(boosted && category.id === 'pistons')) powerFactor *= finite(part.power, 1, 0.5, 2)
    rpmExtra += finite(part.rpm, 0, -1000, 2000)
    coolingExtra += finite(part.cooling, 0, -0.5, 3)
    if (['pistons', 'rods', 'block'].includes(category.id)) strength += finite(part.strength, 0, 0, 2)
    if (category.id !== 'gearbox') shiftFactor *= finite(part.shiftTime, 1, 0.5, 1.5)
  }

  // Rotaries use the block upgrade as housing/seal reinforcement; piston upgrades stay inactive.
  const internalBase = rotary ? 0.8 : nativeBoost > 0 ? 0.9 : 0.65
  const safeBoost = boosted ? Math.min(5, internalBase + strength) : 0
  const boostCap = boosted ? finite(pick('turbo').boostCap, 1.5, 0.5, 5)
    + finite(pick('induction').boostCap, 0, -0.3, 2)
    + finite(pick('wastegate').boostCap, 0, 0, 0.2) : 0
  const mapBoost = mapped ? finite(tune.mapBoost?.[2], 100, 0, 150) / 100 : 1
  const boost = boosted ? Math.min(boostCap, finite(tune.boost, nativeBoost || 0.7, 0, 6) * mapBoost) : 0

  // Normalize factory turbo power at 0.55 bar. Extra pressure cannot grow power without limit.
  const boostFactor = Math.min(5.5, 1 + boost * 0.85) / (1 + nativeBoost * 0.85)
  const timing = finite(tune.timing, 0, -10, 12) + (mapped ? finite(tune.mapTiming?.[2], 0, -10, 10) : 0)
  const timingFactor = finite(1 + timing * 0.011, 1, 0.8, 1.12)
  const optimumAfr = diesel ? 18 : 12.8
  const afr = finite(tune.fuel, optimumAfr, 8, 25)
  const fuelFactor = Math.max(0.8, 1 - Math.abs(afr - optimumAfr) * (diesel ? 0.012 : 0.025))
  const redline = Math.round(Math.max(1500, baseRedline + rpmExtra))
  const limiter = finite(tune.limiter, baseRedline, 1000, 22000)
  const reachedPowerBand = Math.min(1, Math.max(0.4, limiter / (baseRedline * 0.94)))
  const extraRevPower = Math.min(0.04, Math.max(0, Math.min(limiter, redline) / baseRedline - 1) * 0.12)
  const revFactor = reachedPowerBand * (1 + extraRevPower)
  const healthFactor = 0.65 + finite(build.health, 100, 0, 100) / 100 * 0.35
  const stroker = !rotary && pick('crank').id === 'stroker' ? 1.12 : 1
  const flow = { stock: 1.35, '550': 1.8, '1000': 2.7, flex: 8 }[pick('fuelSystem').id] ?? 1.35
  const methanolDemand = !diesel && pick('fuelType').id === 'methanol' ? 1.25 : 1
  const fuelCeiling = baseHp * flow / methanolDemand
  const rawHp = baseHp * powerFactor * boostFactor * timingFactor * fuelFactor * revFactor * healthFactor * stroker
  const hp = Math.round(Math.min(fuelCeiling, rawHp))
  const torqueRpm = Math.max(1000, Math.min(limiter, baseRedline) * (diesel ? 0.68 : rotary ? 0.78 : 0.72))
  const gearbox = pick('gearbox')

  return {
    hp,
    torque: Math.round(hp * 7127 / torqueRpm),
    safeBoost: Math.round(safeBoost * 100) / 100,
    boostCap: Math.round(boostCap * 100) / 100,
    redline,
    cooling: Math.round(Math.max(0.5, 1 + coolingExtra) * 100) / 100,
    gears: Math.round(finite(gearbox.gears, 6, 3, 8)),
    shiftTime: Math.max(0.04, finite(gearbox.shiftTime, 0.32, 0.04, 1) * shiftFactor),
    induction,
  }
}

function ratio(value: number, target: number): number {
  return finite(value, 0, 0, target) / target
}

function ownedBuilds(save: GameSave): { engine: EngineSpec; build: Build }[] {
  return ENGINES.filter(engine => save.owned.includes(engine.id) && save.builds[engine.id])
    .map(engine => ({ engine, build: save.builds[engine.id] }))
}

function anyBuild(save: GameSave, predicate: (build: Build, engine: EngineSpec) => boolean): number {
  return ownedBuilds(save).some(({ engine, build }) => predicate(build, engine)) ? 1 : 0
}

function dynoBest(save: GameSave): number {
  const best = Object.values(save.bestDyno).map(value => finite(value, 0, 0, 100000))
  best.push(finite(save.lastDyno?.hp, 0, 0, 100000))
  return Math.max(0, ...best)
}

function timedProgress(save: GameSave, kind: '0-100' | '0-200', seconds: number): number {
  const best = finite(save.records[kind], 0, 0, 3600)
  return best === 0 ? 0 : best < seconds ? 1 : Math.min(0.99, seconds / best)
}

// The local simulator measures 0–200 instead of a quarter mile, so those three goals use 0–200.
// Conditions requiring unavailable event history use the current owned builds and recorded local stats.
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'firstpull', name: ['Первый замер', 'First Pull'], description: ['Завершите один замер на стенде.', 'Complete one dyno pull.'], reward: 500, progress: save => ratio(save.stats.dynos, 1) },
  { id: 'club200', name: ['Клуб 200', '200 Club'], description: ['Измерьте 200 л.с. на стенде.', 'Make 200 HP on the dyno.'], reward: 1000, progress: save => ratio(dynoBest(save), 200) },
  { id: 'club500', name: ['Клуб 500', '500 Club'], description: ['Измерьте 500 л.с. на стенде.', 'Make 500 HP on the dyno.'], reward: 5000, progress: save => ratio(dynoBest(save), 500) },
  { id: 'boosted', name: ['Под наддувом', 'Boosted'], description: ['Установите или приобретите двигатель с турбонаддувом.', 'Fit a turbo or own a turbocharged engine.'], reward: 750, progress: save => anyBuild(save, (build, engine) => inductionOf(engine, build) !== 'na') },
  { id: 'compound', name: ['Две ступени', 'Compound Interest'], description: ['Установите двухступенчатый наддув и запустите двигатель.', 'Fit compound turbos and start an engine.'], reward: 4000, progress: save => Math.min(ratio(save.stats.starts, 1), anyBuild(save, build => getPart('induction', build.parts.induction).id === 'compound')) },
  { id: 'neighbors', name: ['Соседи против', 'Neighbors Hate You'], description: ['Снимите глушитель и установите прямую трубу или титановый выпуск.', 'Fit a muffler delete with a straight pipe or titanium race exhaust.'], reward: 500, progress: save => anyBuild(save, build => build.parts.muffler === 'delete' && ['straight', 'titanium'].includes(build.parts.exhaust)) },
  { id: 'flutter', name: ['Сту-ту-ту', 'Stu-tu-tu'], description: ['Снимите BOV, наберите 0,2 бар и выполните переключение.', 'Fit a BOV delete, reach 0.2 bar and make a shift.'], reward: 750, progress: save => Math.min(ratio(save.stats.maxBoost, 0.2), ratio(save.stats.shifts, 1), anyBuild(save, (build, engine) => build.parts.bov === 'flutter' && inductionOf(engine, build) !== 'na')) },
  { id: 'lightsout', name: ['Старт дан', 'Lights Out'], description: ['Завершите скоростной заезд.', 'Complete a speed run.'], reward: 1000, progress: save => ratio(save.stats.runs, 1) },
  { id: 'quick', name: ['Быстрый старт', 'Quick Off The Line'], description: ['Разгонитесь до 100 км/ч быстрее чем за 5 секунд.', 'Complete 0–100 km/h in under 5 seconds.'], reward: 3000, progress: save => timedProgress(save, '0-100', 5) },
  { id: 'launch', name: ['Контроль старта', 'Launch Control'], description: ['Разгонитесь до 100 км/ч быстрее чем за 3 секунды.', 'Complete 0–100 km/h in under 3 seconds.'], reward: 10000, progress: save => timedProgress(save, '0-100', 3) },
  { id: 'club300', name: ['Клуб 300 км/ч', '300 Club'], description: ['Достигните 300 км/ч в заезде на максимальную скорость.', 'Reach 300 km/h in a top speed run.'], reward: 10000, progress: save => ratio(save.records['top-speed'] ?? 0, 300) },
  { id: 'fourdigits', name: ['Четыре цифры', 'Four Digits'], description: ['Измерьте 1 000 л.с. на стенде.', 'Make 1,000 HP on the dyno.'], reward: 20000, progress: save => ratio(dynoBest(save), 1000) },
  { id: 'club2000', name: ['Клуб 2000', '2K Club'], description: ['Измерьте 2 000 л.с. на стенде.', 'Make 2,000 HP on the dyno.'], reward: 75000, progress: save => ratio(dynoBest(save), 2000) },
  { id: 'grenaded', name: ['До поломки', 'Grenaded It'], description: ['Доведите здоровье одного из двигателей до нуля.', 'Reduce an owned engine’s health to zero.'], reward: 500, progress: save => anyBuild(save, build => Number.isFinite(build.health) && build.health <= 0) },
  { id: 'collector', name: ['Коллекционер', 'Collector'], description: ['Приобретите 5 разных двигателей.', 'Own 5 different engines.'], reward: 15000, progress: save => ratio(ENGINES.filter(engine => save.owned.includes(engine.id)).length, 5) },
  { id: 'fullgarage', name: ['Полный гараж', 'Full Garage'], description: ['Приобретите 10 разных двигателей.', 'Own 10 different engines.'], reward: 60000, progress: save => ratio(ENGINES.filter(engine => save.owned.includes(engine.id)).length, 10) },
  { id: 'oilburner', name: ['Дизелист', 'Oil Burner'], description: ['Приобретите дизельный двигатель.', 'Own a diesel engine.'], reward: 2000, progress: save => ENGINES.some(engine => engine.fuel === 'diesel' && save.owned.includes(engine.id)) ? 1 : 0 },
  { id: 'rollingcoal', name: ['Дизельная карта', 'Rolling Coal'], description: ['Установите карту Rolling Coal на дизельный двигатель.', 'Fit the Rolling Coal map to a diesel engine.'], reward: 3000, progress: save => anyBuild(save, (build, engine) => engine.fuel === 'diesel' && build.parts.fuelType === 'coal') },
  { id: 'paint', name: ['Свежая краска', 'Fresh Paint'], description: ['Примените купленную отделку к детали двигателя.', 'Apply an unlocked finish to an engine part.'], reward: 500, progress: save => anyBuild(save, build => FINISH_TARGETS.some(target => {
    const finish = build.finishes[target.id]
    return finish !== 'factory' && save.finishes.includes(finish) && FINISHES.some(item => item.id === finish)
  })) },
  { id: 'saved', name: ['Сохранено', 'Saved It'], description: ['Сохраните сборку в гараже.', 'Save a build in the garage.'], reward: 300, progress: save => ratio(save.garage.length, 1) },
  { id: 'twelve', name: ['12-секундная машина', '12-Second Car'], description: ['В этой версии: разгонитесь до 200 км/ч быстрее чем за 13 секунд.', 'In this version: complete 0–200 km/h in under 13 seconds.'], reward: 3000, progress: save => timedProgress(save, '0-200', 13) },
  { id: 'ten', name: ['10-секундная машина', '10-Second Car'], description: ['В этой версии: разгонитесь до 200 км/ч быстрее чем за 11 секунд.', 'In this version: complete 0–200 km/h in under 11 seconds.'], reward: 10000, progress: save => timedProgress(save, '0-200', 11) },
  { id: 'eighth', name: ['Восьмое чудо', 'Eighth Wonder'], description: ['В этой версии: разгонитесь до 200 км/ч быстрее чем за 9 секунд.', 'In this version: complete 0–200 km/h in under 9 seconds.'], reward: 30000, progress: save => timedProgress(save, '0-200', 9) },
  { id: 'speed', name: ['400 км/ч', 'Speed Demon'], description: ['Достигните 400 км/ч в заезде на максимальную скорость.', 'Reach 400 km/h in a top speed run.'], reward: 30000, progress: save => ratio(save.records['top-speed'] ?? 0, 400) },
]
