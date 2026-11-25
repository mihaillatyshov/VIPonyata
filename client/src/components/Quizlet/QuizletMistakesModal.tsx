import { Modal } from "react-bootstrap";

import { quizletQueries } from "api/quizlet";

import { useQuery } from "@tanstack/react-query";

import "./QuizletMistakesModal.css";

interface Props {
    sessionId: number | null;
    onHide: () => void;
}

const QuizletMistakesModal = ({ sessionId, onHide }: Props) => {
    const mistakesQuery = useQuery({
        ...quizletQueries.mistakes(sessionId ?? 0),
        enabled: sessionId !== null,
    });

    return (
        <Modal
            show={sessionId !== null}
            onHide={onHide}
            centered
            scrollable
            className="quizlet-mistakes-modal"
            aria-labelledby="quizlet-mistakes-title"
        >
            <Modal.Header closeButton>
                <div className="quizlet-mistakes-heading">
                    <span className="quizlet-mistakes-icon" aria-hidden="true">
                        <i className="bi bi-journal-text" />
                    </span>
                    <div>
                        <Modal.Title id="quizlet-mistakes-title">Слова с ошибками</Modal.Title>
                        <p className="quizlet-mistakes-subtitle">Повторите слова, которые вызвали трудности</p>
                    </div>
                </div>
            </Modal.Header>
            <Modal.Body>
                {mistakesQuery.isPending && <div role="status">Загрузка...</div>}
                {mistakesQuery.isError && (
                    <div role="alert">
                        <p className="text-danger">Не удалось загрузить ошибки</p>
                        <button className="btn btn-outline-secondary" onClick={() => mistakesQuery.refetch()}>
                            Попробовать снова
                        </button>
                    </div>
                )}
                {mistakesQuery.isSuccess &&
                    (mistakesQuery.data.words.length === 0 ? (
                        <p className="text-muted mb-0">Ошибок нет</p>
                    ) : (
                        <div className="quizlet-mistakes-table-wrap">
                            <table className="quizlet-mistakes-table">
                                <caption className="visually-hidden">
                                    Слова, в которых были ошибки при выполнении
                                </caption>
                                <thead>
                                    <tr>
                                        <th scope="col">Слово</th>
                                        <th scope="col">Чтение</th>
                                        <th scope="col">Перевод</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {mistakesQuery.data.words.map((word) => (
                                        <tr key={word.id}>
                                            <td className="quizlet-mistakes-word" lang="ja">
                                                {word.char_jp || word.word_jp}
                                            </td>
                                            <td lang="ja">{word.word_jp || "—"}</td>
                                            <td>{word.ru || "—"}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    ))}
            </Modal.Body>
        </Modal>
    );
};

export default QuizletMistakesModal;
