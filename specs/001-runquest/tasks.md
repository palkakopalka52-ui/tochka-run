# Tasks — «Точка»

По [плану](plan.md), [модели](data-model.md), [контракту](contracts/http.md) и [историям](spec.md). Порядок задаётся зависимостями ниже.

## Phase 1. Подготовка

- [x] T001 Подключить Spec Kit в среде разработки, определить конституцию в .specify/memory/constitution.md
- [x] T002 Инициализировать зависимости и команды в package.json, package-lock.json и .gitignore

## Phase 2. Основа

- [x] T003 Настроить сборку в tsconfig.json, создать index.html и общие типы shared.ts
- [x] T004 Реализовать схему SQLite, ограничения, сессию и валидацию в server/game.ts и server/index.ts
- [x] T005 [P] Собрать карту из данных OSM в scripts/map.mjs и public/map, описать источник в data/README.md

## Phase 3. US1 — получение точки (P1)

Цель и самостоятельная проверка — получить, восстановить и закрыть выдачу по шагу 1 quickstart.md.

- [x] T006 [US1] Проверить расстояния, отсутствие кандидатов и повторные запросы в tests/game.test.ts
- [x] T007 [US1] Выбрать цель из data/places.json и обработать отказ в server/game.ts
- [x] T008 [US1] Реализовать круги карты, выбор уровня, восстановление и отказ в src/Map.tsx и src/App.tsx

## Phase 4. US2 — фиксация результата (P1)

Цель и проверка — записать движение, отклонить ложный результат и завершить демозабег один раз.

- [x] T009 [US2] Проверить измерения и идемпотентность в tests/game.test.ts
- [x] T010 [US2] Реализовать проверку в shared.ts и транзакцию исхода в server/game.ts
- [x] T011 [US2] Добавить запись, повторную отправку и историю в src/useTracker.ts, src/Trip.tsx, src/Results.tsx и src/App.tsx

## Phase 5. US3 — город (P2)

Цель и проверка — открыть десять видов, установить и перенести дом по шагу 2 quickstart.md.

- [x] T012 [US3] Проверить десять наград и занятые участки в tests/game.test.ts
- [x] T013 [US3] Добавить выдачу и размещение в server/game.ts
- [x] T014 [P] [US3] Нарисовать дома и панораму, реализовать коллекцию в src/Art.tsx и src/City.tsx

## Phase 6. US4 — соревнование (P2)

Цель и проверка — получить ожидаемые четыре таблицы с равными местами и отзывом публикации.

- [x] T015 [US4] Проверить периоды, приватность, ничьи и исключения в tests/game.test.ts
- [x] T016 [US4] Реализовать четыре зачёта, навигацию по месяцам и настройки в server/game.ts, src/Results.tsx и src/App.tsx

## Phase 7. US5 — свой маршрут (P3)

Цель и проверка — создать и пройти маршрут по шагу 3 quickstart.md.

- [x] T017 [US5] Проверить порядок целей и отсутствие игровой награды в tests/game.test.ts
- [x] T018 [US5] Реализовать сохранение и редактирование набора точек в server/game.ts, src/Map.tsx и src/App.tsx

## Phase 8. Приёмка

- [x] T019 Проверить адаптивность и клавиатуру в src/style.css, браузерный сценарий в tests/site.spec.ts
- [x] T020 Выполнить сборку, тесты, аудит пакетов и сверку требований, записать результат в specs/001-runquest/verification.md
- [ ] T021 Перед открытым пилотом провести полевую проверку из specs/001-runquest/quickstart.md и SC-005 с участниками, записать в specs/001-runquest/verification.md

## Зависимости и стратегия

MVP — фазы 1–4. T003 предшествует T004, параллельно возможна T005. US2 зависит от открытой выдачи US1. US3, US4 и US5 используют исход US2. Иллюстрации T014 можно делать параллельно с T013. Каждая история проверяется до интеграции. Сначала локальная приёмка, затем полевая.


## Phase 9. Сверка после независимой критики

- [x] T022 [US2] Отбрасывать одиночные скачки и восстанавливать запись после паузы в shared.ts и src/useTracker.ts, проверить в tests/tracker.test.ts
- [x] T023 [US4] Изолировать согласие, удалять профиль, зачищать старые задания в server/index.ts и server/game.ts, проверить в tests/privacy.spec.ts и tests/game.test.ts
- [x] T024 [US4] Разделить максимум GPS и радиуса в server/game.ts и src/Results.tsx, проверить переход года в tests/game.test.ts
- [x] T025 [US1] Отделить кнопку GPS от демонстрационных данных, убрать пересечения на телефонах в src/style.css и src/Map.tsx, проверить в tests/site.spec.ts
- [x] T026 Подготовить установку сайта на главный экран в public/site.webmanifest и index.html, описать границы Telegram в specs/001-runquest/architecture.md

## Phase 10. «Точка» для телефона

- [x] T027 [US1, US5] Подготовить сеть улиц в scripts/walk.py, общий расчёт в walk-core.ts и проверки мостов в tests/walk.test.ts.
- [x] T028 [US1, US2] Отделить план от факта в src/Map.tsx, src/Trip.tsx и src/Energy.tsx. Проверить экран, вес и полный редактор в tests/site.spec.ts.
- [x] T029 [US3] Реализовать 64 участка, новые дороги и движение в town.ts и src/townScene.ts. Проверить доступные участки в tests/city.test.ts.
- [x] T030 [US1–5] Подготовить изолированную сборку scripts/pages.mjs и проверить её в scripts/test-pages.mjs локально и после публикации.
- [x] T031 Подключить события Mini App в src/telegram.ts и локальную настройку кнопки в scripts/telegram-setup.ts. Проверить управление меню в tests/telegram.test.ts.
- [x] T032 Подтвердить на физическом телефоне, что нажатие кнопки меню бота открывает сайт внутри Telegram. Записать результат в mobile-demo.md.
