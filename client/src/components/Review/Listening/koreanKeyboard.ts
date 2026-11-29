export const KOREAN_ROWS = [
    ["ㅂ", "ㅈ", "ㄷ", "ㄱ", "ㅅ", "ㅛ", "ㅕ", "ㅑ", "ㅐ", "ㅔ"],
    ["ㅁ", "ㄴ", "ㅇ", "ㄹ", "ㅎ", "ㅗ", "ㅓ", "ㅏ", "ㅣ"],
    ["ㅋ", "ㅌ", "ㅊ", "ㅍ", "ㅠ", "ㅜ", "ㅡ"],
];
const keys = "qwertyuiopasdfghjklzxcvbnm";
const letters = KOREAN_ROWS.flat();
export const SHIFTED: Record<string, string> = { ㅂ: "ㅃ", ㅈ: "ㅉ", ㄷ: "ㄸ", ㄱ: "ㄲ", ㅅ: "ㅆ", ㅐ: "ㅒ", ㅔ: "ㅖ" };
const initials = Array.from("ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ");
const vowels = Array.from("ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ");
const finals = Array.from(" ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ");
const pairs: Record<string, string> = {
    ㅗㅏ: "ㅘ",
    ㅗㅐ: "ㅙ",
    ㅗㅣ: "ㅚ",
    ㅜㅓ: "ㅝ",
    ㅜㅔ: "ㅞ",
    ㅜㅣ: "ㅟ",
    ㅡㅣ: "ㅢ",
    ㄱㅅ: "ㄳ",
    ㄴㅈ: "ㄵ",
    ㄴㅎ: "ㄶ",
    ㄹㄱ: "ㄺ",
    ㄹㅁ: "ㄻ",
    ㄹㅂ: "ㄼ",
    ㄹㅅ: "ㄽ",
    ㄹㅌ: "ㄾ",
    ㄹㅍ: "ㄿ",
    ㄹㅎ: "ㅀ",
    ㅂㅅ: "ㅄ",
};

export function keyboardJamo(key: string, shift: boolean): string | null {
    const index = keys.indexOf(key.toLowerCase());
    if (index < 0 || key.length !== 1) return null;
    const letter = letters[index];
    return shift ? (SHIFTED[letter] ?? letter) : letter;
}

export function decomposeKorean(text: string): string {
    return Array.from(text.normalize("NFC"), (char) => {
        const code = char.charCodeAt(0) - 0xac00;
        if (code < 0 || code >= 11172) return char;
        const vowel = vowels[Math.floor(code / 28) % 21];
        const final = finals[code % 28];
        const split = (letter: string) => Object.entries(pairs).find(([, value]) => value === letter)?.[0] ?? letter;
        return initials[Math.floor(code / 588)] + split(vowel) + (final === " " ? "" : split(final));
    }).join("");
}

/** Compose compatibility jamo, including compound vowels/finals and final resyllabification. */
export function composeKorean(raw: string): string {
    const output: string[] = [];
    let initial = "",
        vowel = "",
        final = "";
    const flush = () => {
        if (initial && vowel)
            output.push(
                String.fromCharCode(
                    0xac00 +
                        initials.indexOf(initial) * 588 +
                        vowels.indexOf(vowel) * 28 +
                        (final ? finals.indexOf(final) : 0),
                ),
            );
        else output.push(initial + vowel);
        initial = vowel = final = "";
    };
    for (const char of decomposeKorean(raw)) {
        if (vowels.includes(char)) {
            if (final) {
                const split = Object.entries(pairs).find(([, value]) => value === final)?.[0];
                const nextInitial = split ? split[1] : final;
                final = split ? split[0] : "";
                flush();
                initial = nextInitial;
                vowel = char;
            } else if (vowel) {
                const compound = pairs[vowel + char];
                if (compound) vowel = compound;
                else {
                    flush();
                    vowel = char;
                }
            } else vowel = char;
        } else if (initials.includes(char)) {
            if (initial && vowel && !final && finals.includes(char)) final = char;
            else if (final && pairs[final + char]) final = pairs[final + char];
            else {
                flush();
                initial = char;
            }
        } else {
            flush();
            output.push(char);
        }
    }
    flush();
    return output.join("");
}
