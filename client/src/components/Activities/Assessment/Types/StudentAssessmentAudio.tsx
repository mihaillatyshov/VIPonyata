import { ReactMarkdownWithHtml } from "components/Common/ReactMarkdownWithHtml";
import { TAssessmentAudio } from "models/Activity/Items/TAssessmentItems";

import DictationAudio from "../DictationAudio";
import { StudentAssessmentTypeProps } from "./StudentAssessmentTypeProps";

const StudentAssessmentAudio = ({ data }: StudentAssessmentTypeProps<TAssessmentAudio>) => {
    return (
        <div className="student-assessment-audio__wrapper">
            {data.description && (
                <div className="student-assessment-audio__description prevent-select md-last-pad-zero">
                    <ReactMarkdownWithHtml>{data.description}</ReactMarkdownWithHtml>
                </div>
            )}
            <div className="student-assessment-audio__player-wrap">
                <DictationAudio url={data.url} student />
            </div>
        </div>
    );
};

export default StudentAssessmentAudio;
