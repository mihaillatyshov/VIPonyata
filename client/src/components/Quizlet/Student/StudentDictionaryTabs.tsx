import { useNavigate } from "react-router-dom";

import { studentQuizletPaths } from "./studentQuizletRoutes";

/** Переключатель «Словари сэнсэя» / «Мой словарь». */
const StudentDictionaryTabs = ({ active }: { active: "teacher" | "personal" }) => {
    const navigate = useNavigate();

    const tabs = [
        { key: "teacher", label: "Словари сэнсэя", icon: "bi-layers", path: studentQuizletPaths.view },
        { key: "personal", label: "Мой словарь", icon: "bi-book", path: studentQuizletPaths.personalDictionary },
    ] as const;

    return (
        <div className="quizlet-student-dictionary-tabs" role="tablist" aria-label="Переключение словарей">
            {tabs.map((tab) => (
                <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active === tab.key}
                    className={`btn quizlet-student-dictionary-tab${active === tab.key ? " active" : ""}`}
                    onClick={() => navigate(tab.path)}
                >
                    <i className={`bi ${tab.icon}`} aria-hidden="true" />
                    <span>{tab.label}</span>
                </button>
            ))}
        </div>
    );
};

export default StudentDictionaryTabs;
