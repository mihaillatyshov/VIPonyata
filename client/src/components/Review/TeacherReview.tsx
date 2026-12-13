import { lazy, Suspense, useEffect, useReducer } from "react";
import { useNavigate } from "react-router-dom";

import { reviewQueries, TReviewCatalog } from "api/review";
import Loading from "components/Common/Loading";
import ErrorPage from "components/ErrorPages/ErrorPage";
import ReviewTrainingHistory from "components/Review/ReviewTrainingHistory";

import { useQuery } from "@tanstack/react-query";

import ReviewBlockResults from "./ReviewBlockResults";
import ReviewFlashcardSession from "./ReviewFlashcardSession";
import { ReviewDictionariesPage, ReviewDictionaryPage, ReviewTopicPage } from "./ReviewLibraryPages";
import { REVIEW_ROUTE_PATHS, ReviewRoute, useReviewRoute } from "./reviewRoutes";
import { initialReviewSetupState, reviewSetupReducer } from "./reviewSetupReducer";
import ReviewStatusesPanel from "./ReviewStatusesPanel";
import { formatSessionStartDateTime, getReviewTrainingModeLabel, getReviewWordLanguage } from "./reviewTraining";
import ReviewTrainingResults from "./ReviewTrainingResults";
import ReviewTrainingSetup from "./ReviewTrainingSetup";
import { ReviewTrainingState, useReviewTraining } from "./useReviewTraining";
import { getSelectedReviewWritingWords } from "./Writing/reviewWritingModel";
import { useReviewWritingTraining } from "./Writing/useReviewWritingTraining";

import "components/Quizlet/FlashcardExercise.css";
import "components/Quizlet/QuizletSessionResults.css";
import "components/Quizlet/QuizletShared.css";
import "./TeacherReview.css";

const MODE_TABS: Array<{ kind: ReviewRoute["kind"]; label: string; icon: string; path: string }> = [
    { kind: "root", label: "Словари", icon: "bi-book", path: REVIEW_ROUTE_PATHS.root },
    { kind: "training", label: "Тренировка", icon: "bi-layers", path: REVIEW_ROUTE_PATHS.training },
    { kind: "history", label: "История", icon: "bi-clock-history", path: REVIEW_ROUTE_PATHS.history },
    { kind: "statuses", label: "Статусы", icon: "bi-bar-chart", path: REVIEW_ROUTE_PATHS.statuses },
];

const ReviewWritingTrainer = lazy(() => import("./Writing/ReviewWritingTrainer"));

const ReviewModeTabs = ({ activeKind, historyCount }: { activeKind: ReviewRoute["kind"]; historyCount: number }) => {
    const navigate = useNavigate();
    const selectedKind = activeKind === "dictionary" || activeKind === "topic" ? "root" : activeKind;

    return (
        <nav className="quizlet-teacher-nav" aria-label="Разделы Review">
            {MODE_TABS.map((tab) => (
                <button
                    key={tab.kind}
                    type="button"
                    aria-current={selectedKind === tab.kind ? "page" : undefined}
                    className={`quizlet-teacher-nav__tab${selectedKind === tab.kind ? " is-active" : ""}`}
                    onClick={() => navigate(tab.path)}
                >
                    <i className={`bi ${tab.icon}`} aria-hidden="true" />
                    <span>{tab.label}</span>
                    {tab.kind === "history" && <span className="review-history-count">{historyCount}</span>}
                </button>
            ))}
        </nav>
    );
};

const ReviewResumeBanner = ({
    training,
    catalog,
    writing,
    onResumeWriting,
}: {
    training: ReviewTrainingState;
    catalog: TReviewCatalog;
    writing?: ReturnType<typeof useReviewWritingTraining>;
    onResumeWriting?: (finish: boolean) => void;
}) => {
    const saved = writing
        ? writing.savedSession && {
              isFinished: false,
              startedAt: writing.savedSession.startedAt,
              topicIds: writing.savedSession.topicIds,
              openedWordIds: writing.savedSession.answers.map((answer) => answer.wordId),
              initialWordIds: writing.savedSession.words.map((word) => word.id),
              mode: "topics" as const,
          }
        : training.savedTrainingSession;
    const hasError = writing ? writing.hasError : training.hasSavedTrainingSessionError;

    if (training.trainingSession !== null) {
        return null;
    }

    if (saved === null || saved.isFinished) {
        return hasError ? (
            <div className="review-library-container review-resume-banner">
                <div className="alert alert-warning mb-0">Не удалось восстановить незавершенное повторение</div>
            </div>
        ) : null;
    }

    const topicTitleById = new Map(catalog.topics.map((topic) => [topic.id, topic.title]));
    const topicTitles = saved.topicIds
        .map((topicId) => topicTitleById.get(topicId))
        .filter((title): title is string => Boolean(title));

    return (
        <>
            <div className="review-library-container review-resume-banner">
                <div className="alert alert-warning d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-2 mb-0">
                    <div>
                        <div className="fw-semibold mb-1">Есть незавершенное повторение</div>
                        <div className="small">
                            Тип:{" "}
                            {writing
                                ? writing.savedSession?.mode === "typing"
                                    ? "Вспомни и напечатай"
                                    : writing.savedSession?.mode === "listening"
                                      ? "Послушать"
                                      : "Нарисуй"
                                : getReviewTrainingModeLabel(saved.mode)}{" "}
                            • Прогресс: {saved.openedWordIds.length}/{saved.initialWordIds.length}
                        </div>
                        <div className="small">Начало: {formatSessionStartDateTime(saved.startedAt)}</div>
                        {topicTitles.length > 0 && <div className="small">Темы: {topicTitles.join(", ")}</div>}
                    </div>
                    <div className="d-flex gap-2">
                        <button
                            type="button"
                            className="btn btn-warning"
                            onClick={writing ? () => onResumeWriting?.(false) : training.continueSavedTraining}
                        >
                            Продолжить
                        </button>
                        <button
                            type="button"
                            className="btn btn-outline-danger"
                            onClick={writing ? () => onResumeWriting?.(true) : training.finishSavedTraining}
                        >
                            Завершить
                        </button>
                    </div>
                </div>
            </div>
            {hasError && (
                <div className="review-library-container review-resume-banner">
                    <div className="alert alert-warning mb-0">Не удалось восстановить незавершенное повторение</div>
                </div>
            )}
        </>
    );
};

const TeacherReviewContent = ({ catalog }: { catalog: TReviewCatalog }) => {
    const navigate = useNavigate();
    const { pathname, route } = useReviewRoute();
    const [setup, dispatchSetup] = useReducer(reviewSetupReducer, initialReviewSetupState);
    const training = useReviewTraining(catalog, setup);
    const writing = useReviewWritingTraining(catalog, training.persistTrainingHistory);
    const listening = useReviewWritingTraining(catalog, training.persistTrainingHistory, "listening");
    const typing = useReviewWritingTraining(catalog, training.persistTrainingHistory, "typing");
    const activeWriting = route.kind === "typing" ? typing : route.kind === "listening" ? listening : writing;
    const { trainingSession, currentWord } = training;

    const cardsFinished = trainingSession?.isFinished ?? false;
    const drawingFinished = writing.session?.finished ?? false;
    const listeningFinished = listening.session?.finished ?? false;
    const typingFinished = typing.session?.finished ?? false;

    useEffect(() => {
        if (cardsFinished || drawingFinished || listeningFinished || typingFinished) {
            dispatchSetup({ type: "clearTrainingSelection" });
        }
    }, [cardsFinished, drawingFinished, listeningFinished, typingFinished]);

    const isSessionRoute = route.kind === "flashcards" || route.kind === "results";

    useEffect(() => {
        if (
            (route.kind === "writing" || route.kind === "listening" || route.kind === "typing") &&
            !activeWriting.session
        ) {
            dispatchSetup({
                type:
                    route.kind === "typing" ? "setTyping" : route.kind === "listening" ? "setListening" : "setWriting",
            });
            navigate(REVIEW_ROUTE_PATHS.training, { replace: true });
        }
    }, [route.kind, activeWriting.session, navigate]);

    const resumeWriting = (finish: boolean, listen = false, type = false) => {
        (type ? typing : listen ? listening : writing).resume(finish);
        dispatchSetup({ type: type ? "setTyping" : listen ? "setListening" : "setWriting" });
        navigate(type ? REVIEW_ROUTE_PATHS.typing : listen ? REVIEW_ROUTE_PATHS.listening : REVIEW_ROUTE_PATHS.writing);
    };

    const startTraining = () => {
        if (!setup.writing) {
            training.startConfiguredTraining();
            return;
        }
        const words = getSelectedReviewWritingWords(catalog, setup.selectedTopicIds).filter(
            (word) => !setup.listening || word.language === "ko",
        );
        if (!words.length) return;
        const wordIds = new Set(words.map((word) => word.id));
        const topicIds = [
            ...new Set(catalog.words.filter((word) => wordIds.has(word.id)).map((word) => word.topic_id)),
        ];
        (setup.typing ? typing : setup.listening ? listening : writing).start(words, topicIds, setup.listeningPrompt);
        navigate(
            setup.typing
                ? REVIEW_ROUTE_PATHS.typing
                : setup.listening
                  ? REVIEW_ROUTE_PATHS.listening
                  : REVIEW_ROUTE_PATHS.writing,
        );
    };

    // Страница соответствует тренировке: идёт — карточки, завершена — результаты, нет — выбор топиков.
    useEffect(() => {
        if (trainingSession !== null) {
            const targetPath = trainingSession.isFinished ? REVIEW_ROUTE_PATHS.results : REVIEW_ROUTE_PATHS.flashcards;
            if (pathname !== targetPath) {
                navigate(targetPath, { replace: true });
            }
            return;
        }

        if (isSessionRoute) {
            navigate(REVIEW_ROUTE_PATHS.training, { replace: true });
        }
    }, [trainingSession, pathname, isSessionRoute, navigate]);

    const resetTraining = () => {
        training.resetTraining();
        dispatchSetup({ type: "clearTrainingSelection" });
        navigate(REVIEW_ROUTE_PATHS.training);
    };

    const renderLibrary = () => {
        if (route.kind === "root") {
            return <ReviewDictionariesPage catalog={catalog} />;
        }

        if (route.kind === "dictionary") {
            const dictionary = catalog.dictionaries.find((item) => item.id === route.dictionaryId);
            return dictionary ? (
                <ReviewDictionaryPage key={dictionary.id} catalog={catalog} dictionary={dictionary} />
            ) : null;
        }

        if (route.kind === "topic") {
            const topic = catalog.topics.find((item) => item.id === route.topicId);
            return topic ? <ReviewTopicPage key={topic.id} catalog={catalog} topic={topic} /> : null;
        }

        return null;
    };

    // Каждый ответ меняет ключ — карточка перемонтируется и снова показывает лицевую сторону.
    const answersCount =
        trainingSession === null
            ? 0
            : Object.values(trainingSession.assessments).reduce(
                  (total, assessment) => total + assessment.forgot + assessment.partial + assessment.remember,
                  0,
              );

    if (route.kind === "writing" || route.kind === "listening" || route.kind === "typing") {
        return (
            <div className="container quizlet-page quizlet-drawing-page">
                <div className="quizlet-teacher-page review-page">
                    <Suspense fallback={<Loading />}>
                        {activeWriting.session && (
                            <ReviewWritingTrainer
                                key={activeWriting.session.startedAt}
                                initialProgress={activeWriting.session}
                                onProgress={activeWriting.persist}
                                onFirstAnswer={activeWriting.submitFirstAnswer}
                                onBack={() => {
                                    activeWriting.close();
                                    navigate(REVIEW_ROUTE_PATHS.training);
                                }}
                            />
                        )}
                    </Suspense>
                    {activeWriting.hasError && (
                        <p className="alert alert-warning" role="alert">
                            Не удалось сохранить прогресс письма. Не закрывайте страницу до завершения тренировки.
                        </p>
                    )}
                    {activeWriting.memoryStateError && (
                        <p className="alert alert-danger" role="alert">
                            {activeWriting.memoryStateError}
                        </p>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div className="container quizlet-page">
            <div className="quizlet-teacher-page review-page">
                {!isSessionRoute && (
                    <ReviewModeTabs activeKind={route.kind} historyCount={training.trainingHistory.length} />
                )}
                {!isSessionRoute && <ReviewResumeBanner training={training} catalog={catalog} />}
                {!isSessionRoute && (
                    <ReviewResumeBanner
                        training={training}
                        catalog={catalog}
                        writing={writing}
                        onResumeWriting={(finish) => resumeWriting(finish)}
                    />
                )}

                {!isSessionRoute && (
                    <ReviewResumeBanner
                        training={training}
                        catalog={catalog}
                        writing={listening}
                        onResumeWriting={(finish) => resumeWriting(finish, true)}
                    />
                )}

                {!isSessionRoute && (
                    <ReviewResumeBanner
                        training={training}
                        catalog={catalog}
                        writing={typing}
                        onResumeWriting={(finish) => resumeWriting(finish, false, true)}
                    />
                )}

                {renderLibrary()}

                {(route.kind === "training" || route.kind === "statuses") && (
                    <div className="quizlet-main-container">
                        <div className="review-training-setup">
                            {route.kind === "training" && (
                                <ReviewTrainingSetup
                                    catalog={catalog}
                                    setup={setup}
                                    dispatch={dispatchSetup}
                                    memoryStateError={training.memoryStateError}
                                    onStart={startTraining}
                                />
                            )}

                            {route.kind === "statuses" && <ReviewStatusesPanel catalog={catalog} />}
                        </div>
                    </div>
                )}

                {route.kind === "history" && (
                    <ReviewTrainingHistory
                        entries={training.trainingHistory}
                        topics={catalog.topics}
                        hasStorageError={training.hasTrainingHistoryError}
                    />
                )}

                {route.kind === "flashcards" &&
                    trainingSession !== null &&
                    !trainingSession.isFinished &&
                    currentWord !== null && (
                        <ReviewFlashcardSession
                            key={`${trainingSession.startedAt}:${answersCount}`}
                            session={trainingSession}
                            word={currentWord}
                            language={getReviewWordLanguage(currentWord, catalog)}
                            speakJpAfterFlip={setup.speakJpAfterFlip}
                            autoSpeakCards={setup.autoSpeakCards}
                            isUpdatingFrozen={training.isUpdatingWordMemoryState}
                            onReveal={training.revealCurrentWord}
                            onAnswer={training.answerCurrentWord}
                            onFinish={training.finishCurrentTraining}
                            onToggleFrozen={training.toggleCurrentWordFrozen}
                        />
                    )}

                {route.kind === "flashcards" &&
                    trainingSession?.block &&
                    !trainingSession.isFinished &&
                    trainingSession.queue.length === 0 && (
                        <ReviewBlockResults
                            block={trainingSession.block}
                            elapsed={Math.max(0, trainingSession.elapsedSeconds - trainingSession.block.startedElapsed)}
                            onContinue={training.continueNextBlock}
                            onFinish={training.finishCurrentTraining}
                        />
                    )}

                {route.kind === "results" && trainingSession !== null && trainingSession.isFinished && (
                    <ReviewTrainingResults
                        session={trainingSession}
                        memoryStateError={training.memoryStateError}
                        onRepeatForgotten={training.repeatForgotten}
                        onRepeatAll={training.repeatAll}
                        onReset={resetTraining}
                    />
                )}
            </div>
        </div>
    );
};

const TeacherReview = () => {
    const catalogQuery = useQuery(reviewQueries.catalog());

    if (catalogQuery.isError) {
        return (
            <ErrorPage
                errorImg="/svg/SomethingWrong.svg"
                textMain="Не удалось загрузить раздел 復習"
                textDisabled="Попробуйте перезагрузить страницу"
            />
        );
    }

    if (catalogQuery.isPending) {
        return <Loading />;
    }

    return <TeacherReviewContent catalog={catalogQuery.data} />;
};

export default TeacherReview;
