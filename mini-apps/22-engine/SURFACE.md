# Рабочая сцена Engine Lab

Режим Operate. Аудитория: посетитель портфолио, который пробует сборку и работу двигателя на телефоне или компьютере. Референс и команда «Начинай создание» задают направление и разрешают реализацию без дополнительного выбора концепций.

## Direction contract

THESIS: функциональный анимированный разрез двигателя занимает основное место; приборы и педали показывают последствия действий в том же экране.

OWN-WORLD: чёрный экран #000, угольная поверхность #111, светлая тема #e9eef1, красная клапанная крышка #b72f42, голубая телеметрия #4cb3f0, янтарное предупреждение #e5a93b. Manrope Variable обслуживает кириллицу, латиницу, кнопки и читаемые числа. Металл, охлаждение и впуск получают цвет непосредственно в разрезе двигателя; предметная палитра интерфейса сохраняет отдельную семантику для состояния, предупреждений и действий.

STORY: короткая карьерная цепочка обучает запуску и ручному управлению, замеру исходной сборки, выбору заметного улучшения, безопасной настройке и финальному скоростному испытанию. Каждая ступень опирается на фактическое состояние симуляции и требует ручного получения награды; после финала все панели и свободные испытания остаются доступны. Прогресс относится к локальному игроку.

FIRST VIEWPORT: компактная шапка с возвратом, названием, деньгами, звуком, паузой и настройками; ниже восемь разделов, включая выбранную сцену Engine, и одна компактная цель, начинающаяся с ближайшего действия. На desktop широкий двигатель слева, тахометр и телеметрия справа, панель управления следует ниже. На телефонах 320/390px навигация — два ряда по четыре пункта; цель и двигатель предшествуют панели управления, а запуск, переключение передач и стенд видны в первом экране и не перекрывают разрез двигателя. Педали подписаны как удерживаемые действия на экране; карьерная цель также явно говорит удерживать газ перед переключением передачи. Телеметрия остаётся в обычном потоке ниже и доступна прокруткой. Подробные мобильные панели также остаются в потоке; длинная панель карьеры прокручивается отдельно на desktop и естественно раскрывается на телефоне. Навигация не теряет локальное состояние симуляции.

FORM: mechanical cutaway and component language follow the supplied Advance Engine Simulation references; the screen-shell direction extends the existing world through the measured true-black-flat application style, seed 0000000022687240. The live Canvas2D cutaway keeps its observed side-on layout but uses shallow cast-metal side planes, visible liner and piston depth, soft offset contact shadows, a single upper-left key light, and a restrained measuring plane for 2.5D depth. Below 600px of canvas width, a layout-specific centered crop gives the inline cylinders, banked cylinders or rotary housing more of the available area while retaining each type's native intake and moving internals; a compact side outlet preserves lift-off flashes, and the wide bench keeps the complete assembly. ENERGY 2 / RHYTHM 2 / MOTION 2. Signature interaction: under throttle the linked mechanisms move, RPM and boost rise, metal heats and brief exhaust flashes appear on lift-off. No alternate visual identity replaces the pinned mechanical scene.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
