import { TQuizletSessionWithQueue } from "api/quizlet";
import { TQuizletQuizType } from "models/TQuizlet";

import FlashcardExercise from "../FlashcardExercise";
import MatchingExercise from "../MatchingExercise";
import QuizletSessionResults from "../QuizletSessionResults";
import TrainingSessionHeader from "../TrainingSessionHeader";
import WritingExercise from "../WritingExercise";
import { getWritingPrompt } from "../writingModel";
import QuizletDrawingExercise from "./QuizletDrawingExercise";
import { QuizletSessionState } from "./useQuizletSession";

const MATCHING_PAGE_SIZE = 12;
const KNOWN_QUIZ_TYPES: TQuizletQuizType[] = ["pair", "flashcards", "writing", "drawing"];

interface QuizletTrainingSessionProps {
    session: TQuizletSessionWithQueue;
    state: QuizletSessionState;
    onFinish: () => void;
}

/** Идущая тренировка (карточки, пары или «Вспомни и напечатай») либо её результаты. */
const QuizletTrainingSession = ({ session, state, onFinish }: QuizletTrainingSessionProps) => {
    const matchingTotalPages = Math.max(1, Math.ceil(session.total_words / MATCHING_PAGE_SIZE));
    const matchingCurrentPage = Math.min(
        matchingTotalPages,
        Math.floor(session.correct_answers / MATCHING_PAGE_SIZE) + 1,
    );

    const header = (
        <TrainingSessionHeader
            incorrectAnswers={session.incorrect_answers}
            elapsedSeconds={state.liveElapsedSeconds}
            currentPosition={session.correct_answers}
            totalWords={session.total_words}
            currentPage={session.quiz_type === "pair" ? matchingCurrentPage : 1}
            totalPages={session.quiz_type === "pair" ? matchingTotalPages : 1}
            onFinishTraining={state.endNow}
        />
    );

    return (
        <div
            className={`quizlet-session-shell ${session.is_finished ? "quizlet-session-results" : "p-3"}`}
            {...state.interactionProps}
        >
            {!session.is_finished && !KNOWN_QUIZ_TYPES.includes(session.quiz_type) && (
                <div className="mb-3">
                    <div className="training-session-header-shell">{header}</div>
                </div>
            )}

            {!session.is_finished && session.quiz_type === "pair" && (
                <div className="quizlet-main-container matching-session-wrapper">
                    <div className="matching-session-header">{header}</div>
                    <MatchingExercise
                        words={state.orderedSessionWords}
                        pairMode={session.pair_mode}
                        showHints={session.show_hints}
                        onAttempt={state.submitPairAttempt}
                    />
                </div>
            )}

            {!session.is_finished && session.quiz_type === "flashcards" && (
                <FlashcardExercise
                    words={state.orderedSessionWords}
                    queue={state.queue}
                    showHints={session.show_hints}
                    direction={session.translation_direction}
                    autoSpeakAfterFlip={state.autoSpeakAfterFlip}
                    onAutoSpeakAfterFlipChange={state.setAutoSpeakAfterFlip}
                    totalWords={session.total_words}
                    unresolvedCount={state.unresolvedCount}
                    incorrectAnswers={session.incorrect_answers}
                    elapsedSeconds={state.liveElapsedSeconds}
                    onFinishTraining={state.endNow}
                    onWordVisible={state.markFlashcardVisible}
                    onAnswer={state.submitFlashcard}
                />
            )}

            {!session.is_finished && session.quiz_type === "drawing" && (
                <QuizletDrawingExercise key={session.id} session={session} state={state} />
            )}

            {!session.is_finished && session.quiz_type === "writing" && (
                <WritingExercise
                    instruction={session.instruction}
                    promptLanguage={session.writing_mode === "kanji_kana" ? "ja" : "ru"}
                    words={state.orderedSessionWords.map((word) => ({
                        ...word,
                        ru: getWritingPrompt(word, session.writing_mode ?? "translation_kana"),
                    }))}
                    queue={state.queue}
                    totalWords={session.total_words}
                    unresolvedCount={state.unresolvedCount}
                    incorrectAnswers={session.incorrect_answers}
                    elapsedSeconds={state.liveElapsedSeconds}
                    onFinishTraining={state.endNow}
                    onAnswer={state.submitWritingAnswer}
                    onComplete={state.finishWriting}
                />
            )}

            {session.is_finished && (
                <QuizletSessionResults
                    quizType={session.quiz_type}
                    drawingMode={session.drawing_mode}
                    words={state.orderedSessionWords}
                    elapsedSeconds={session.elapsed_seconds}
                    onRetryAll={state.retryAll}
                    onRetryIncorrect={state.retryIncorrect}
                    onRetryRemaining={state.retryRemaining}
                    onFinish={onFinish}
                />
            )}
        </div>
    );
};

export default QuizletTrainingSession;
