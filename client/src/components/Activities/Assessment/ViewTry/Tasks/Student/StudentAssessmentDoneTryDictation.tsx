import { useState } from "react";

import { TAssessmentCheckedItemBase, TAssessmentDoneTryDictation } from "models/Activity/Items/TAssessmentItems";

import DictationAudio from "../../../DictationAudio";
import DictationFeedback from "../../../DictationFeedback";
import { AssessmentDoneTryTaskBaseProps } from "../AssessmentDoneTryTaskBase";

export const StudentAssessmentDoneTryDictation = ({
    data,
}: AssessmentDoneTryTaskBaseProps<TAssessmentDoneTryDictation, TAssessmentCheckedItemBase>) => {
    const [opened, setOpened] = useState<Record<string, boolean>>({});
    return (
        <div>
            <p>
                С первой проверки: {Object.values(data.results ?? {}).filter((result) => result.correct).length} из{" "}
                {data.segments.length} предложений верно.
            </p>
            {data.segments.map((segment, index) => (
                <details
                    className="border rounded p-3 mb-2"
                    key={segment.id}
                    onToggle={(event) => {
                        const open = event.currentTarget.open;
                        setOpened((previous) => ({ ...previous, [segment.id]: open }));
                    }}
                >
                    <summary>
                        Предложение {index + 1} —{" "}
                        {data.results?.[segment.id]
                            ? data.results[segment.id].correct
                                ? "верно"
                                : "есть ошибки"
                            : "не проверено"}
                    </summary>
                    {opened[segment.id] && <DictationAudio url={data.url} range={segment} />}
                    {data.results?.[segment.id] ? (
                        <>
                            <DictationFeedback result={data.results[segment.id]} />
                            {data.results[segment.id].correction && (
                                <div className="mt-3">
                                    <strong>После исправления</strong>
                                    <DictationFeedback result={data.results[segment.id].correction!} />
                                </div>
                            )}
                        </>
                    ) : (
                        <p className="text-muted mt-2">Ответ: {data.drafts?.[segment.id] || "не введён"}</p>
                    )}
                </details>
            ))}
        </div>
    );
};
