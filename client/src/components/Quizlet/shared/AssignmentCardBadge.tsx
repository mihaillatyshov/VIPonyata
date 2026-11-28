import styles from "./AssignedWork.module.css";

const AssignmentCardBadge = ({ kind }: { kind: "tests" | "tasks" | "quizlet" }) => {
    const { icon, label } = {
        tests: { icon: "bi-ui-checks-grid", label: "Тест" },
        tasks: { icon: "bi-journal-check", label: "Домашняя работа" },
        quizlet: { icon: "bi-collection", label: "Quizlet" },
    }[kind];

    return (
        <div className={styles.badge}>
            <i className={`bi ${icon}`} aria-hidden="true" />
            <span>{label}</span>
        </div>
    );
};

export default AssignmentCardBadge;
