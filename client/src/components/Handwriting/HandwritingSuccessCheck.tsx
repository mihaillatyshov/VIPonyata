export default function HandwritingSuccessCheck({ label }: { label: string }) {
    return (
        <span className="handwriting-success-check" role="status">
            <span className="visually-hidden">{label}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path
                    d="m5 12 4 4 10-10"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </svg>
        </span>
    );
}
