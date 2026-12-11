# Robot.Pult

Тренажёр пульта робота FANUC (iPendant, R-30iB Plus) и языка TP. Работает на телефоне как приложение (PWA, офлайн) и в браузере на ПК.

Это тренажёр. Он не заменяет инструктаж по безопасности и обучение у FANUC.

## Что есть

- **Движок робота:** 6 осей, прямая и обратная кинематика, пределы осей, досягаемость, WORLD, USER, TOOL, UFRAME и UTOOL.
- **Движение:** J и L, % и мм/с, FINE и CNT, Override с VFINE и FINE, в T1 не больше 250 мм/с.
- **Язык TP:** J/L P[n] и PR[n], WAIT, DO/RO, R[] с арифметикой, IF/JMP/LBL, SELECT, CALL, FOR/ENDFOR, OFFSET и Tool_Offset, UFRAME_NUM, UTOOL_NUM, PAYLOAD, TIMER, MESSAGE.
- **Выполнение:** STEP, SHIFT+FWD, SHIFT+BWD, HOLD, продолжение, ABORT, время симулированное.
- **Безопасность и Alarm:** Deadman, Not-Halt на пульте и шкафу, Schutztür, коллизия, пределы, батарея и Mastering, тексты на русском.
- **UOP:** PNS, RSR, PROD_START, *HOLD, *IMSTP, CMDENBL, FAULT.
- **Пульт как машина состояний:** SELECT, EDIT, DATA, POSITION, ALARM, I/O, SETUP Frames (Direct Entry и три точки), SYSTEM Master/Cal, FILE (Backup и Restore), MENU, FCTN.
- **Редактор TP на пульте:** POINT, TOUCHUP, [INST] по группам, [EDCMD] (вставка, удаление, копирование, перенумерация, Undo), правка частей строки стрелками и [CHOICE], POSITION для P[].
- **Сцена 3D:** робот, Greifer, стол, Säule, ограждение и Schutztür, тени, оси TCP и User Frame, цели, коллизия видна красным. Зум щипком, двойным тапом и кнопками.
- **Ячейка Linie:** Band с подачей Karton и Lichtschranke, Vakuumgreifer, Palette 2x2 в два слоя, Magazin с Zwischenlagen, партнёр-SPS (Teil bereit, Palette voll, замена Palette).
- **Пульт на экране:** на телефоне выдвижная панель снизу, мультитач (Deadman + SHIFT одним пальцем, Jog другим); на ПК справа целиком, управление с клавиатуры.
- **Миры 1-9:** пульт и безопасность, Jog, системы координат, первая программа, Greifer и сигналы, логика, Palette, Robot и SPS, Störungen. У каждого шага и испытания проверка результата и тест решения. Подсказки лесенкой, Показать ответ и Вставить ответ, звёзды, ранги, ежедневная миссия.
- **Мир 10:** ячейка LINEx, ждёт данных о настоящей ячейке.
- **Песочница:** обе ячейки без заданий, программы сохраняются на устройстве.

## Разработка

```
npm install
npm run dev
npm test
npm run build
```

Структура и правила: [CLAUDE.md](CLAUDE.md).
