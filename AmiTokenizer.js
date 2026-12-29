class AmiTokenizer {
    static KEYWORDS = new Set([
        "CH",
        "SK",
        
        "MR",
        
        "JLEG",

        "SC",
        "HDC",
        "DC",
        "TR",
        "DTR",

        "X",
        "T",
        "F",
        "E",
        
        "SLST",

        "INC",
        "DEC",

        "V",
        "A",

        "BLO",
        "FLO",

        "BOB",
        "POP",

        "Q",
        "G",

        "FO",
        "CLS",
        "FCLS"
    ]);

    tokenize(text) {
        const tokens = [];
        let i = 0;

        while (i < text.length) {
            const ch = text[i];
            let match;

            // 공백
            if (/\s/.test(ch)) {
                i++;
                continue;
            }

            match = text.substring(i).match(/^@endpart\b/i);
            if (match) {
                tokens.push({ type: "PART_END" });
                i += match[0].length;
                continue;
            }

            match = text.substring(i).match(/^@endleg\b/i);
            if (match) {
                tokens.push({ type: "LEG_END" });
                i += match[0].length;
                continue;
            }

            match = text.substring(i).match(
                /^@part\s+([A-Za-z가-힣_][A-Za-z0-9가-힣_-]*)/i
            );
            if (match) {
                tokens.push({
                    type: "PART_START",
                    value: match[1]
                });
                i += match[0].length;
                continue;
            }

            match = text.substring(i).match(
                /^@leg\s+([A-Za-z가-힣_][A-Za-z0-9가-힣_-]*)/i
            );
            if (match) {
                tokens.push({
                    type: "LEG_START",
                    value: match[1]
                });
                i += match[0].length;
                continue;
            }

            match = text.substring(i).match(
                /^@join-legs\s+a\s*=\s*(\d+)\s+b\s*=\s*(\d+)\s+ch\s*=\s*(\d+)/i
            );
            if (match) {
                tokens.push({
                    type: "JOIN_LEGS",
                    value: {
                        leftCount: Number(match[1]),
                        rightCount: Number(match[2]),
                        chainCount: Number(match[3])
                    }
                });
                i += match[0].length;
                continue;
            }

            // 붙임
            match = text.substring(i).match(
                /^@mount\s+(?:R(\d+)|(start)\b)/i
            );

            if (match) {
                tokens.push({
                    type: "MOUNT",
                    value: match[1]
                        ? Number(match[1])
                        : "start"
                });

                i += match[0].length;
                continue;
            }

            match = text.substring(i).match(
                /^@join\s+([A-Za-z가-힣_][A-Za-z0-9가-힣_-]*:[A-Za-z가-힣_][A-Za-z0-9가-힣_-]*)\s*=\s*(\d+)\s+([A-Za-z가-힣_][A-Za-z0-9가-힣_-]*:[A-Za-z가-힣_][A-Za-z0-9가-힣_-]*)\s*=\s*(\d+)\s+ch\s*=\s*(\d+)/i
            );

            if (match) {
                tokens.push({
                    type: "JOIN_FOUNDATION",
                    value: {
                        left: {
                            attachment: match[1],
                            count: Number(match[2])
                        },
                        right: {
                            attachment: match[3],
                            count: Number(match[4])
                        },
                        chainCount: Number(match[5])
                    }
                });

                i += match[0].length;
                continue;
            }

            // R5-R9
            match = text.substring(i).match(/^R(\d+)-R?(\d+)/i);
            if (match) {
                tokens.push({
                    type: "ROUND_RANGE",
                    start: Number(match[1]),
                    end: Number(match[2])
                });

                i += match[0].length;
                continue;
            }

            // R5
            match = text.substring(i).match(/^R(\d+)/i);
            if (match) {
                tokens.push({
                    type: "ROUND",
                    value: Number(match[1])
                });

                i += match[0].length;
                continue;
            }

            // +[eye]
            match = text.substring(i).match(/^\+\[([^\]]+)\]/);
            if (match) {
                tokens.push({
                    type: "ATTACH",
                    value: match[1]
                });

                i += match[0].length;
                continue;
            }

            // [white]
            match = text.substring(i).match(/^\[([^\]]+)\]/);
            if (match) {
                tokens.push({
                    type: "COLOR",
                    value: match[1]
                });

                i += match[0].length;
                continue;
            }

            // 숫자
            match = text.substring(i).match(/^\d+/);
            if (match) {
                tokens.push({
                    type: "NUMBER",
                    value: Number(match[0])
                });

                i += match[0].length;
                continue;
            }

            // 키워드 또는 IDENTIFIER
            match = text.substring(i).match(/^[A-Za-z가-힣_][A-Za-z0-9가-힣_-]*/);
            if (match) {
                const word = match[0];
                const upper = word.toUpperCase();

                if (AmiTokenizer.KEYWORDS.has(upper)) {
                    tokens.push({
                        type: upper
                    });
                } else {
                    tokens.push({
                        type: "IDENTIFIER",
                        value: word
                    });
                }

                i += match[0].length;
                continue;
            }

            switch (ch) {
                case '(':
                    tokens.push({ type: "LPAREN" });
                    i++;
                    continue;

                case ')':
                    tokens.push({ type: "RPAREN" });
                    i++;
                    continue;

                case ',':
                    tokens.push({ type: "COMMA" });
                    i++;
                    continue;

                case '*':
                    tokens.push({ type: "STAR" });
                    i++;
                    continue;

                case ':':
                    tokens.push({ type: "COLON" });
                    i++;
                    continue;

                case '=':
                    tokens.push({ type: "EQUAL" });
                    i++;
                    continue;
            }

            throw new Error(
                `Unknown character '${ch}' at ${i}`
            );
        }

        return tokens;
    }
}

window.AmiTokenizer = AmiTokenizer;