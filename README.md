# Diller Discord Bot

Игровой Discord-бот со ставками и мини-казино, использующий **только** slash-команды, кнопки, select-меню и модальные окна.

## Стек

- Node.js + TypeScript
- discord.js v14 (slash-команды, buttons, modals)
- Prisma + SQLite (локальный файл `data.db`)
- Redis (`REDIS_URL`) для сессий, лимитов и анти-спама

## ENV переменные

Необходимы следующие переменные окружения:

- `BOT_TOKEN` - токен Discord-бота
- `REDIS_URL` - строка подключения к Redis
- `DEFAULT_RTP` - базовый RTP для игр (в процентах, например `0.96`)
- `GLOBAL_COMMISSION` - глобальная комиссия казино (например `0.02`)

## Основные команды

- Пользовательские: `/balance`, `/profile`, `/top`, `/rating`, `/daily`, `/shop`
- Игры: `/blind`, `/dice`, `/duel`, `/tug`, `/intervention`
- Столы: `/table create`, `/table join`, `/table list`, `/table leave`
- Настройки: `/settings` (только админы/владелец сервера)

Бот не позволяет использовать текстовые/префиксные команды - только slash-интерфейс.

## Быстрый старт (разработка)

1. Установите зависимости:

```bash
npm install
```

2. Сгенерируйте Prisma-клиент и примените миграции (после заполнения `prisma/schema.prisma`):

```bash
npx prisma generate
npx prisma migrate dev
```

3. Запустите бота в dev-режиме:

```bash
npm run dev
```

4. Для деплоя slash-команд используйте:

```bash
npm run deploy:commands
```

## Архитектура

- `src/index.ts` - входная точка приложения
- `src/bot.ts` - инициализация Discord-клиента и обработка interaction'ов
- `src/config` - работа с ENV и конфигами
- `src/db` - Prisma и репозитории
- `src/commands` - реализация slash-команд и UI-потоков
- `src/games` - реализация игр и `GameInterface`
