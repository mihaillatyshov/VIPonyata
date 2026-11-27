import styles from "./CanvasGuides.module.css";

export default function CanvasGuides() {
    // Display only: recognition reads the separate ink canvas underneath.
    return (
        <svg className={styles.overlay} viewBox="0 0 300 300" aria-hidden="true" focusable="false">
            <path
                d="M150 10V290 M10 150H290"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeDasharray="12 10"
                strokeLinecap="round"
            />
        </svg>
    );
}
