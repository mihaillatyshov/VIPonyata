import { getQuizletModeTags, QuizletModeDetails } from "./quizletTagLabels";
import styles from "./QuizletModeTags.module.css";

export const QuizletTag = ({ label }: { label: string }) => <span className={styles.tag}>{label}</span>;

const QuizletModeTags = ({ mode }: { mode: QuizletModeDetails }) => (
    <>
        {getQuizletModeTags(mode).map((label) => (
            <QuizletTag key={label} label={label} />
        ))}
    </>
);

export default QuizletModeTags;
