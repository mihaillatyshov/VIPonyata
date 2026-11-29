# Клиент: архитектура

React 19 + TypeScript (strict) + Vite 8. UI: react-bootstrap / Bootstrap 5 (SCSS) + bootstrap-icons. Серверные данные и сессия пользователя: TanStack Query 5; UI-состояние: локальный state, `useReducer`, React-контекст страницы. Роутинг: react-router-dom 7 (`BrowserRouter`). DnD: `@dnd-kit`. Markdown в заданиях: `react-markdown` + `rehype-raw`.

В редакторах тестов и заданий Tasks `FuriganaEditorScope` обрабатывает горячие клавиши в текстовых полях.
Ctrl+B в тех же полях оборачивает выделение в `<strong>` и снимает жирное повторным нажатием.
Для явно выделенных существующих `**…**`, `__…__`, `<b>` и `<strong>` поддерживается снятие выделения;
остальная сохранённая Markdown/HTML-разметка не переписывается. Сочетания работают и при русской раскладке.
Автопроверка вводимых ответов игнорирует добавленные теги жирного; прежние буквальные ответы также принимаются.
Ctrl+U добавляет фуригану:
чтение определяется для всего выделенного слова, но обычный `<ruby>` получают только группы иероглифов.
Кана до, после и между ними остаётся вне подсказки (например, `お<ruby>土産<rt>みやげ</rt></ruby>`).
Повторное сочетание внутри ruby или по всему выделенному слову удаляет подсказки и сохраняет текст слова.
Чтение запрашивается через teacher-only `POST /api/furigana/reading`
(`api/furigana.ts`), сервер использует локальный словарь pykakasi. После добавления отдельная панель не открывается;
чтение исправляется непосредственно в ruby в исходном поле редактора. Если чтение не найдено, показывается ошибка.
Ручные ruby не преобразуются автоматически; предпросмотр, прохождение и просмотр попыток используют существующий
`ReactMarkdownWithHtml` и розовую подсказку при наведении. В Tasks применяется тот же редактор, формат JSON не меняется.
В предпросмотре учителя и у ученика ruby сохраняет розовое оформление без серого фона.
В исходных полях редактора `useFuriganaSourceHighlight` рисует серый фон только под текстом внутри ruby,
синхронизируя его с переносами, прокруткой и изменением размеров. Сами input/textarea и их значения сохраняются;
теги и rt/rp не подсвечиваются. Постоянная подсказка про Ctrl+U не выводится.
При прокрутке видимая область подсветки ограничивается viewport и внутренними scroll-контейнерами;
body/html повторно не обрезают слой, иначе подсветка пропадает у заданий ниже первого экрана.

Японский текст карточек, словарей, тренировок, тестов и Tasks, включая ruby/rt, использует
Zen Maru Gothic: обычное и жирное начертания из `OtherData/fonts`. `Common/JapaneseFont.scss` подключает
локальные WOFF2: японские символы и основной текст (кириллица, латиница, цифры) разделены на файлы,
чтобы страницы без японского текста не загружали большие японские наборы. Основной русский шрифт — тоже Zen Maru Gothic.
Заголовки и названия разделов сохраняют прежний декоративный APJapanesefont: `PageTitle`, навигация
с `.ap-japanesefont`, `.bubble__title`, редактируемый заголовок Quizlet и заголовок окна подтверждения теста.
Сборка файлов и копирование OFL: `python scripts/build_zen_maru_fonts.py` из `client/` (нужны fonttools и brotli).

## Структура `src/`

```
main.tsx                 корень: QueryClientProvider + App, глобальные стили (bootstrap.scss, assets/scss/index.scss)
App.tsx                  сессия (userQueries.session → /api/islogin), обработчик 401, выбор маршрутов по роли, все <Route>
api/                     слой запросов по фичам (user, courses, lessons, activities, dictionary, notifications, quizlet,
                         review, tasks): типы ответов, ключи кеша, queryOptions, мутации
components/
  Activities/            Lexis (Drilling, Hieroglyph), Assessment (редактор, прохождение, просмотр попыток), общие виджеты
  Authentication/        логин, регистрация, профиль
  Courses/, Lessons/     списки, карточки, страницы создания/редактирования
  Dictionary/            словарь ученика
  Quizlet/               тренировки слов: StudentQuizlet (→ Student/), TeacherQuizletManager (→ Teacher/), общие
                         компоненты в shared/ (редактор таблицы слов, карточки, хлебные крошки), упражнения Matching/Flashcard/Writing
  Tasks/                 банк заданий и домашние работы: TeacherTasksManager (→ Teacher/), StudentTasksPage
  Review/                повторение слов учителем: TeacherReview + страницы словарей, тренировка (useReviewTraining)
  Notifications/, History/, MainPage/, NavBar/, WheelTrainer/, ErrorPages/, Common/, Form/
libs/                    ServerAPI (fetch-обёртка), queryClient (TanStack Query), user (сессия: useUserIsTeacher, setSessionUser,
                         resetSession), useRedirectOnApiError (уход со страницы по 403/404), Status (LoadStatus), useCursorPagedList (списки с «Показать ещё»), useTimer, autosize-утилиты, DragAndDrop
models/                  TS-типы данных API (TCourse, TLesson, TQuizlet, TTasks, TNotification, Activity/...)
requests/                старые вынесенные запросы (User, Activity); новое — в api/
ui/                      мелкие переиспользуемые UI-компоненты
validators/              валидаторы форм
themes/                  CSS-модуль тем (используется тема Violet)
```

Алиасы импортов (`vite.config.ts` + `tsconfig.json` `paths`): `api/`, `assets/`, `components/`, `libs/`, `models/`, `requests/`, `themes/`, `ui/`, `validators/`.

## Маршрутизация и роли

Review делит тренировку карточек во всех режимах выбора слов на блоки по 20 заданий,
«Нарисуй» — по 10. `Review/reviewBlocks.ts` хранит текущий блок, ответы, оставшиеся слова
и ошибки для следующего блока. Повторы занимают места в лимите следующего блока;
«частично» и «не помню» в карточках, неверный ответ в рисовании требуют повтора.
После блока показываются его отдельные итоги без невыполненных слов и кнопка
«Следующий блок». Когда новые слова закончились, короткие блоки ошибок продолжаются
до правильного ответа. Итог всей тренировки сохраняет сведения об ошибках при первом
прохождении; в карточках по-прежнему учитываются все оценки. Состояние блока и повторы
сохраняются в localStorage, старые незавершённые сессии переводятся на блоки при загрузке.

`/review/training` предлагает режим «Нарисуй» (`/review/training/writing`).
`Review/Writing/` выбирает отдельные топики словарей поддерживаемого языка (галочка
словаря выбирает все его непустые топики, частичный выбор отмечается промежуточным состоянием) и ведёт отдельную сессию
с результатами первого ответа, повтором ошибок и оставшихся слов. Результат живёт
до выхода из режима; статусы Review, история карточек и API сохранения запоминания
не затрагиваются. Карточка, исправление и подсветка используют `Quizlet/WritingExercise`;
необязательный `renderInput` заменяет клавиатуру, сохраняя её прежнее поведение в Quizlet.
В режиме «Нарисуй» число кликабельных ячеек соответствует числу слоговых блоков первого
варианта из словаря (пробелы и знаки пунктуации не считаются). Каждая ячейка хранит
рисунок и распознанный слог; можно вернуться и исправить любую ячейку. Через 500 мс
после окончания рисования или отмены черты результат автоматически обновляется.
Рисование доступно во время фонового распознавания; версия рисунка защищает ячейку
от запоздалого результата после изменения или очистки. «Следующий» только переключает
ячейку. «Проверить»
распознаёт все оставшиеся рисунки и затем проверяет ответ целиком. Для одного блока
кнопки «Следующий» нет. Длина служит только подсказкой интерфейсу и не передаётся модели.
`Handwriting/` содержит общий холст perfect-freehand, ONNX Worker, реестр языков
`languages.ts` и `HandwritingExercise`, который используют Review и Quizlet. В Quizlet режим `drawing`
доступен в назначениях учителя и самостоятельной тренировке (`/quizlet/drawing`).
`drawing_mode` задаёт пары ответ/задание: `kanji_kana`, `kana_translation`, `kanji_translation`.
Слова без нужных полей исключаются; достаточно одного подходящего слова. Ответы,
результаты и повторения используют существующие API Quizlet, холст и экран исправления
сохраняются локально для продолжения сессии. Режим `writing` сохраняет ввод с клавиатуры.
Язык задаёт предобработку, worker/декодер и правила единицы письма.
Зарегистрированы корейский и японский; для каждого используется отдельная модель.
Распознаватель получает только рисунок. Сравнение со словарём происходит по «Проверить»;
пустые/многосимвольные результаты и несобранные буквы хангыля не добавляются в ответ.

Все маршруты — в `App.tsx`. При старте приложение ждёт ответ `/api/islogin` (пока — полноэкранный Loading). Затем:

- `getRoute(teacherEl, studentEl, unloggedEl = <NavigateHome/>)` — разные страницы по роли;
- `getTeacherRoute(el)` — только учитель; `getLoggedRoute(el)` — любой авторизованный.

Страницы (кроме `LoginPage`, `MainPage`, `NavBar`, `ErrorPage`) подключаются через `lazy()` и грузятся отдельными чанками; `<Routes>` обёрнут в `Suspense`. Новую страницу добавляй так же — `lazy(() => import("components/..."))`, не через барелы `components/Quizlet`, `components/Tasks` (они склеивают страницы учителя и ученика в один чанк). Если чанк не загрузился (после деплоя старые файлы удаляются), `main.tsx` один раз перезагружает страницу по `vite:preloadError`.

Проверка ролей на клиенте — только UX; реальная проверка доступа на сервере.

## Работа с API

Низкий уровень — `libs/ServerAPI.ts`: `AjaxGet/AjaxPost/AjaxPatch/AjaxDelete<T>({ url, body?, urlParams?, signal? })`.

- `urlParams` кодируются, `null`/`undefined` пропускаются; `Content-Type: application/json` — только если есть `body`; пустой ответ (204) → `undefined`.
- Ошибка — `ApiError`: `kind` (`http` — ответ 4xx/5xx, `network` — нет ответа, `parse` — не JSON, `abort` — отменён), `status` (0 без ответа), `json`, `response`. `isProcessableError<T>(e)` — ответ сервера с JSON; `getApiErrorMessage(e, "Текст по умолчанию")` — `json.message` или запасной текст. Поле `isServerError` сохранено для старого кода.
- Ответ 401 (сессия истекла) → обработчик из `App.tsx` очищает кеш запросов и сбрасывает пользователя (показывается вход).
- Загрузка файлов — отдельно через `FormData` (`components/Form/InputImage.tsx`, `InputAudio.tsx`).

Над ним — модули `api/<фича>.ts` и TanStack Query (`libs/queryClient.ts`: повтор только для сетевых ошибок и 5xx, без перезапроса при фокусе окна):

```ts
// api/quizlet.ts
export const quizletKeys = { all: ["quizlet"] as const, catalog: () => [...quizletKeys.all, "catalog"] as const, ... };
export const quizletQueries = {
    catalog: () => queryOptions({
        queryKey: quizletKeys.catalog(),
        queryFn: ({ signal }) => AjaxGet<TQuizletCatalog>({ url: "/api/quizlet/groups", signal }),
    }),
};
export const deleteQuizletGroup = (groupId: number) => AjaxDelete({ url: `/api/quizlet/groups/${groupId}` });

// компонент
const catalogQuery = useQuery(quizletQueries.catalog());
if (catalogQuery.isError) return <ErrorPage ... />;
if (catalogQuery.isPending) return <Loading />;

await deleteQuizletGroup(id);
await queryClient.invalidateQueries({ queryKey: quizletKeys.catalog() }); // перезапрос; устаревший запрос отменяется
```

- Новый код: запросы — только через `api/`, данные — через `useQuery`/`useMutation`, без ручного `LoadStatus` и `useEffect`-загрузок.
- Редакторы с локальным черновиком (таблицы слов) инициализируются из данных один раз и перемонтируются по `key`; после сохранения берут свежие данные из результата `onSave` (`queryClient.fetchQuery`), а не из эффекта на изменение пропсов.
- Старый код: данные с состоянием загрузки хранятся как `LoadStatus.DataDoneOrNotDone<T>`: `{ loadStatus: LoadStatus.DONE, ...data } | { loadStatus: NONE|LOADING|ERROR }`.

## Состояние

- Глобального стора нет (Redux удалён). **Правило:** серверные данные — кеш TanStack Query (`api/`), UI-состояние — в компонентах (`useState`/`useReducer`), общее для поддерева страницы — через React-контекст.
- **Сессия:** запрос `userQueries.session()` (`/api/islogin`, `staleTime: Infinity`); читается хуками `libs/user.ts` (`useSessionUser`, `useUserIsTeacher`, `useGetAuthorizedUserSafe`). Вход/регистрация — `setSessionUser(json)`; выход и 401 — `resetSession()` (удаляет из кеша данные прежнего пользователя).
- **Уведомления** (`api/notifications.ts`, хуки — `components/Notifications/useNotificationsHub.ts`): счётчик непрочитанных — запрос с `refetchInterval` 60 с в `NotificationsPoller` (единственный опрос; во фоновой вкладке не идёт, при возвращении обновляется, если старше 15 с); остальные читают его через `useUnreadNotificationsCount()` без своих запросов. Данные главной ученика (уведомления, назначения, статистика) — запрос `studentHub` (`staleTime` 15 с), `useNotificationsHubSync` перезапрашивает его при росте счётчика; витрина собирается чистой функцией `MainPage/assignmentsHubModel.ts`.
- **Прохождение активностей** (`api/activities.ts`): ответы ученика хранятся прямо в кеше запроса (`setQueryData`) и автосохраняются на сервер; у этих запросов `staleTime: Infinity` и `gcTime: 0` — пока страница открыта, данные не перезапрашиваются, а при следующем заходе прогресс берётся с сервера. Состояние текущего задания лексики — `StudentLexisContext` (`useReducer` в `StudentLexisPage`); запись ответа в задание assessment — `StudentAssessmentTaskContext` (предоставляют `StudentAssessmentPage` и `StudentHomeworkAssignmentPage`).
- Курсы, уроки, словарь — `api/courses.ts`, `api/lessons.ts` (`useLessonQuery` — с редиректом по 403/404), `api/dictionary.ts`. History, результаты попыток и страницы создания/редактирования пока грузят данные сами в `useEffect`.
- Большие страницы устроены как оркестратор (разбор URL → подкомпоненты) + хуки состояния (`useQuizletSession`, `useReviewTraining`, `useWheelTrainerStudio`); сложные формы — `useReducer` (`*Reducer.ts`, `assignmentWizard.ts`).
- `localStorage` — черновики/шаблоны WheelTrainer, незавершённая тренировка и история TeacherReview.

## Стили

CSS Modules (`Style*.module.css`) для старых частей, обычные `.css` рядом с компонентом для новых (Quizlet, Tasks, Review), глобальный SCSS в `assets/scss`. Шрифты — WOFF2 в `assets/fonts` (подключаются в `App.css`), генерируются скриптом `client/scripts/build_fonts.py` из TTF в `client/fonts-src`. `APJapanesefont` разрезан на части (латиница/символы, кана, кандзи) по `unicode-range`: браузер скачивает только нужные. Семейство `APJapanesefont` — только японские символы, `APJapanesefontImportant` — весь шрифт.

## Сборка

`npm run build` → `dist/`: стартовый чанк `index-*.js` (~270 КБ, react/bootstrap/tanstack-query + логин и главная), отдельные чанки страниц и `ReactMarkdownWithHtmlImpl` (react-markdown + rehype-raw, ~290 КБ; грузится только где есть markdown). В `index.html` подключена Яндекс.Метрика. Содержимое `public/` копируется в `dist` как есть.
