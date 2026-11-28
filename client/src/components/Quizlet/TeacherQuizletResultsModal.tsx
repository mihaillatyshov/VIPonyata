import { CloseButton, Modal } from "react-bootstrap";

import { quizletQueries } from "api/quizlet";

import { useQuery } from "@tanstack/react-query";

import QuizletSessionResults from "./QuizletSessionResults";

import "./QuizletMistakesModal.css";

interface Props {
    sessionId: number | null;
    onHide: () => void;
}

export default function TeacherQuizletResultsModal({ sessionId, onHide }: Props) {
    const resultsQuery = useQuery({
        ...quizletQueries.session(sessionId ?? 0),
        enabled: sessionId !== null,
    });

    return (
        <Modal
            show={sessionId !== null}
            onHide={onHide}
            centered
            scrollable
            className="quizlet-mistakes-modal quizlet-teacher-results-modal"
            aria-label="Результаты выполнения задания"
        >
            <Modal.Body>
                <div className="quizlet-teacher-results-card">
                    <CloseButton className="quizlet-teacher-results-close" onClick={onHide} aria-label="Закрыть" />
                    {resultsQuery.isPending && <div role="status">Загрузка результатов...</div>}
                    {resultsQuery.isError && (
                        <div role="alert">
                            <p className="text-danger">Не удалось загрузить результаты</p>
                            <button className="btn btn-outline-secondary" onClick={() => resultsQuery.refetch()}>
                                Попробовать снова
                            </button>
                        </div>
                    )}
                    {resultsQuery.isSuccess && (
                        <QuizletSessionResults
                            key={sessionId}
                            quizType={resultsQuery.data.session.quiz_type}
                            drawingMode={resultsQuery.data.session.drawing_mode}
                            words={resultsQuery.data.words}
                            elapsedSeconds={resultsQuery.data.session.elapsed_seconds}
                        />
                    )}
                </div>
            </Modal.Body>
        </Modal>
    );
}
