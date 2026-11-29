import { TAssessmentCheckedItemBase, TAssessmentDoneTryDictation } from "models/Activity/Items/TAssessmentItems";

import DictationAudio from "../../../DictationAudio";
import DictationFeedback from "../../../DictationFeedback";
import { dictationTime } from "../../../dictationUtils";
import { AssessmentDoneTryTaskBaseProps } from "../AssessmentDoneTryTaskBase";

export const StudentAssessmentDoneTryDictation = ({
    data,
}: AssessmentDoneTryTaskBaseProps<TAssessmentDoneTryDictation, TAssessmentCheckedItemBase>) => (
    <div className="dictation-results">
        <p className="dictation-results-summary">
            Верно: {Object.values(data.results ?? {}).filter((result) => result.correct).length} из{" "}
            {data.segments.length}
        </p>
        {data.segments.map((segment, index) => {
            const result = data.results?.[segment.id];
            return (
                <div className="dictation-result-row" key={segment.id}>
                    <div className="dictation-result-audio">
                        <span className="dictation-result-number" aria-label={`Предложение ${index + 1}`}>
                            {index + 1}
                        </span>
                        <span className="dictation-result-time">
                            {dictationTime(segment.startMs)}–{dictationTime(segment.endMs)}
                        </span>
                        <DictationAudio url={data.url} range={segment} compact />
                    </div>
                    <div className="dictation-result-content">
                        {result ? (
                            <>
                                <DictationFeedback result={result} compact />
                                {result.correction && (
                                    <div className="dictation-result-correction">
                                        <span>После исправления</span>
                                        <DictationFeedback result={result.correction} compact />
                                    </div>
                                )}
                            </>
                        ) : (
                            <p className="text-muted mb-0">Ответ: {data.drafts?.[segment.id] || "не введён"}</p>
                        )}
                    </div>
                </div>
            );
        })}
    </div>
);
