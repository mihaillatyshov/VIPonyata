import { TReviewWordStatus } from "models/TReview";

const ReviewStatusPlant = ({ status }: { status: TReviewWordStatus }) => (
    <svg viewBox="0 0 80 80" className="review-status-plant" fill="none" aria-hidden="true">
        <circle cx="40" cy="40" r="39" fill="currentColor" opacity="0.11" />
        <g stroke="currentColor" strokeWidth="3.8" strokeLinecap="round" strokeLinejoin="round">
            {status === "shaky" ? (
                <>
                    <path d="M40 64V39C40 27 31 20 16 20c0 17 7 24 24 24" />
                </>
            ) : status === "passive" ? (
                <>
                    <path d="M40 65V35M40 46C23 46 15 38 15 23c16 0 25 7 25 23ZM40 34C40 19 49 13 65 13c0 15-8 22-25 22Z" />
                </>
            ) : (
                <>
                    <path d="M40 65V31M40 49C24 49 16 43 16 35c14-2 24 3 24 14ZM40 54c16 0 24-7 24-19-15 0-24 6-24 19Z" />
                    <g fill="currentColor" stroke="none" opacity="0.78">
                        <ellipse cx="40" cy="15" rx="8" ry="13" />
                        <ellipse cx="27" cy="23" rx="12" ry="8" transform="rotate(30 27 23)" />
                        <ellipse cx="53" cy="23" rx="12" ry="8" transform="rotate(-30 53 23)" />
                        <ellipse cx="32" cy="35" rx="8" ry="12" transform="rotate(30 32 35)" />
                        <ellipse cx="48" cy="35" rx="8" ry="12" transform="rotate(-30 48 35)" />
                    </g>
                    <circle cx="40" cy="26" r="7" fill="#e2ce80" stroke="none" />
                </>
            )}
        </g>
    </svg>
);

export default ReviewStatusPlant;
