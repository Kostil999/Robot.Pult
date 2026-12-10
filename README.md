# Robot.Pult

Тренажёр пульта робота FANUC (iPendant, R-30iB Plus) и языка TP. Работает на телефоне как приложение (PWA, офлайн) и в браузере на ПК.

Это тренажёр. Он не заменяет инструктаж по безопасности и обучение у FANUC.

## Что есть (шаг 1)

- **Движок робота:** 6 осей, прямая и обратная кинематика, пределы осей, досягаемость, WORLD, USER, TOOL, UFRAME и UTOOL.
- **Движение:** J и L, % и мм/с, FINE и CNT, Override с VFINE и FINE, в T1 не больше 250 мм/с.
- **Язык TP:** J/L P[n] и PR[n], WAIT, DO/RO, R[] с арифметикой, IF/JMP/LBL, SELECT, CALL, FOR/ENDFOR, OFFSET и Tool_Offset, UFRAME_NUM, UTOOL_NUM, PAYLOAD, TIMER, MESSAGE.
- **Выполнение:** STEP, SHIFT+FWD, SHIFT+BWD, HOLD, продолжение, ABORT, время симулированное.
- **Безопасность и Alarm:** Deadman, Not-Halt на пульте и шкафу, Schutztür, коллизия, пределы, батарея и Mastering, тексты на русском.
- **UOP:** PNS, RSR, PROD_START, *HOLD, *IMSTP, CMDENBL, FAULT.
- **Пульт как машина состояний:** SELECT, EDIT (POINT, TOUCHUP), DATA, POSITION, ALARM, I/O, SETUP Frames, SYSTEM Master/Cal, MENU, FCTN.
- Прототип экрана на `#/lab`.

## Разработка

```
npm install
npm run dev
npm test
npm run build
```

Структура и правила: [CLAUDE.md](CLAUDE.md).
