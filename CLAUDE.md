# Robot.Pult

PWA-игра, которая учит работать с пультом робота FANUC (iPendant, контроллер R-30iB Plus, как у роботов LINEx на линии 270077) и программировать на языке TP. Основная платформа телефон (iPhone), также ноутбук и ПК. Позже возможен перенос на React Native / Expo. Формат как у SPS-тренажёра (Kostil999/SPS) и CMD-тренажёра (Kostil999/CMD): урок, потом испытания, у каждого мира свой стиль.

Это тренажёр, он не заменяет инструктаж по безопасности и обучение у FANUC. В уроках про безопасность это говорится прямо.

## Стек

Vite + React 19 + TypeScript, vite-plugin-pwa, vitest. Шрифты Golos Text и JetBrains Mono локально через @fontsource, всё работает офлайн. Робот рисуется через three.js (шаг 2).

## Архитектура (важно для переноса на React Native)

- `src/engine/` - робот и контроллер. Чистый TS, без DOM и React.
  - `math.ts` - векторы, матрицы, позиции X Y Z W P R (R = Rz(r) Ry(p) Rx(w)), frames, кватернионы, User Frame по трём точкам, TCP по трём точкам.
  - `kinematics.ts` - модель M-20iA (упрощённо): прямая и обратная кинематика, пределы осей, J2/J3 interaction, досягаемость. J3 как у FANUC: угол предплечья к горизонту. J5 = -90 значит инструмент вниз, W P R = 180 0 0.
  - `controller.ts` - контроллер: режим, Servo, Override (VFINE, FINE, 1..100), COORD, UFRAME/UTOOL, R[], PR[], таймеры, I/O (DI DO RI RO UI UO), Alarm и история, движение J и L (FINE, CNT), Jog, интерпретатор TP (STEP, FWD, BWD, HOLD, продолжение, ABORT, CALL), UOP (PNS, RSR, PROD_START, *HOLD, *IMSTP), батарея и Mastering. Время симулированное: `tick(ms)`. Окружение (столкновения) подключается через `Env.penetration`.
  - `tp.ts` - язык TP: строки программы как данные (`Instr`), текст как на пульте, сборщики для контента.
  - `pendant.ts` - пульт как машина состояний: `press`/`release` клавиш, экраны (HINTS, SELECT, EDIT, DATA, PR_DETAIL для PR[] и P[], POSITION, ALARM, IO, FRAMES, FRAME_DETAIL с Direct Entry и Three Point, MASTER, USER, FILE с Backup и RESTORE на UD1:), MENU, FCTN, выбор UTOOL/UFRAME, ввод чисел и текста (`setText`), `view()` отдаёт всё, что рисует интерфейс. Курсор EDIT идёт за строкой выполняемой программы.
  - `editor.ts` - редактор TP: поля строки (`fieldsOf`: число, выбор, текст; стрелки влево/вправо, [CHOICE]), меню INST по группам, EDCMD (Insert, Delete, Copy/Paste, Renumber, Undo).
  - `alarms.ts` - коды Alarm (SRVO, MOTN, INTP, TPIF, SYST), текст на русском: что случилось и что делать.
  - `safety.ts` - Deadman (3 положения), Not-Halt, Schutztür, ограничение 250 мм/с в T1.
- `src/sim/` - ячейки. Чистый TS. `cell.ts`: `Cell` склеивает контроллер и окружение (пол, Schutzzaun, Schutztür, Tisch, Säule как боксы), рука, Greifer и Karton в нём как цепочка сфер для `Env.penetration`, маркеры-цели, опора под Karton по площади. Ячейки `training` (миры 1-4, 6, 9) и `linie` (Band, Lichtschranke, Vakuumgreifer, Palette 2x2x2, Magazin с Zwischenlagen, партнёр-SPS; миры 5, 7, 8). `devices.ts`: Karton, Greifer (Finger или Vakuum) с DO/DI, Band с подачей и Lichtschranke, Palette (`slotsFilled`), SPS (Teil bereit, Palette voll и замена Palette по DO). Сигналы ячейки подписаны в `io`.
- `src/content/` - миры `world1.ts` .. `world9.ts`, общие помощники в `helpers.ts`. Шаг урока: текст, quiz или задание с `check(ctx)` (true или что ещё не так) и `solution` (список `Act`: нажатия, Deadman, ключ, Jog до условия, `jogTo` точки в WORLD, `fwd` с SHIFT до конца программы, `input` для DI/RI/UI как кнопка или SPS, `program` для Вставить ответ в заданиях на программу, `battery`). `setup` готовит ячейку. Урок идёт подряд: шаги продолжают состояние. `content.test.ts`: до решения проверка не проходит, после проходит, в T1 нет превышения 250 мм/с.
- `src/game/` - `run.ts` (контекст, выполнение решений, текст шагов), `hints.ts` (лесенка подсказок), `progress.ts` (прогресс, ранги, звёзды, серия, ежедневная миссия без повторов и только по пройденному), `worlds.ts`, `lookup.ts`.
- `src/ui/` - только веб. `scenes/RobotScene.tsx` (three.js, OrbitControls, двойной тап, кнопки + - и весь вид), `Pendant.tsx` (пульт, мультитач через pointer capture, клавиатура ПК), `Workbench.tsx` (ПК: сцена и текст слева, пульт справа; телефон: выдвижная панель снизу), `SignalPanel.tsx`, экраны. Стиль свой, не из SPS: графитовые пластины со срезанным углом, жёлтый FANUC, светодиоды, сетка-чертёж. При переезде на Expo переписывается только эта папка.

Не тянуть DOM, React или браузерные API в engine, sim, content и game.

## Порядок работы

1. Каркас PWA, движок робота (кинематика, J/L, frames) и пульт как машина состояний, с тестами. Готово.
2. Сцена робота (three.js) с анимацией и пульт на экране. Миры 1-2. Готово. Свободная ячейка на `#/sandbox`.
3. Редактор программ TP на пульте (INST, Point, TOUCHUP, EDCMD, правка полей стрелками и [CHOICE], POSITION для P[]), выполнение по строке и непрерывно. Готово (`engine/editor.ts`).
4. Миры 3-9. Готово.
5. Мир 10: ячейка LINEx как на работе. Перед этим спросить у пользователя детали ячейки и модель Palettierroboter.
6. Песочница: `#/sandbox`, выбор ячейки, программы, R[], PR[] и Frames сохраняются на устройстве (`game/sandbox.ts`). Готово.

## Правила уроков

Объяснять простыми словами, как другу без опыта: короткие фразы, сначала что это и зачем, потом как. Термин сначала пояснить обычными словами. Задание спрашивает ровно то, что объяснено в тексте урока. Сложное по шагам: какую кнопку нажать, что появится на экране пульта, куда смотреть. В тексте урока только шаблон или пример на других данных, никогда не готовый ответ. Подсказки лесенкой: подсказки автора, потом автоматические из решения, потом Показать ответ и Вставить ответ (или по шагам, какие кнопки жать); в испытании с ответом одна звезда. Проверяется результат, а не порядок нажатий.

## Тексты

Тексты на русском. Кнопки и меню пульта по-английски, как на настоящем FANUC. Оборудование и термины по-немецки: Roboter, Greifer, Band, Lichtschranke, Palette, Zwischenlage, Schutztür, Störung, Quittieren, Not-Halt, Handbetrieb, Automatik. Без длинных тире, без кавычек-ёлочек, без штампов.

## Телефон (уроки из SPS и CMD)

- `#root` с `env(safe-area-inset-*)`, кнопка Назад 44x44.
- `text-size-adjust: 100%`, моноширинные поля `-webkit-text-size-adjust: none`.
- Щипок и двойной тап страницы запрещены (`main.tsx`, `touch-action: pan-y`). Пульт и сцена помечены `data-touch="own"` и обрабатывают касания сами (мультитач: Deadman и SHIFT одним пальцем, Jog другим).
- Пульт прикреплён к низу выдвижной панелью, тянется за всю верхнюю полосу.

## Команды

- `npm run dev` - локальный сервер
- `npm test` - тесты движка и решений заданий
- `npm run build` - проверка типов и сборка в dist
- Деплой: push в main, GitHub Actions публикует на GitHub Pages (`.github/workflows/deploy.yml`).
