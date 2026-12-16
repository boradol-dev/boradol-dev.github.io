class AmiParser {
    current() {
        return this.tokens[this.pos];
    }

    advance() {
        return this.tokens[this.pos++];
    }

    match(type) {
        const token = this.current();

        if (!token || token.type !== type) {
            return null;
        }

        return this.advance();
    }

    expect(type) {
        const token = this.current();

        if (!token || token.type !== type) {
            throw new Error(
                `Expected '${type}' but got '${token?.type}'`
            );
        }

        return this.advance();
    }
    // =====
    parse(tokens) {
        this.tokens = tokens;
        this.pos = 0;
        const document = {
            part: null,
            mount: null,
            join: null,
            rounds: [],
            parts: []
        };

        // Head
        if ( this.current()?.type === "IDENTIFIER" ) {
            document.part = this.advance().value;
        } else {
            throw new Error("Part name expected");
        }

        if ( this.current()?.type === "IDENTIFIER" ) {
            // 도형 추가
            while ( this.current()?.type === "IDENTIFIER" ) {
                document.parts.push(this.advance().value);
            }
        }

        while ( this.current() ) {
            const token = this.current();

            if ( token.type === "ROUND" || token.type === "ROUND_RANGE" ) {
                document.rounds.push( this.parseRound() );
                continue;
            }

            if (token.type === "MOUNT") {
                document.mount = {
                    round: token.value
                };

                this.advance();

                continue;
            }

            if (token.type === "JOIN_FOUNDATION") {
                if (document.rounds.length > 0) {
                    throw new Error("@join must appear before the first round");
                }
                if (document.join) {
                    throw new Error("Only one @join declaration is allowed");
                }

                document.join = this.advance().value;
                continue;
            }

            throw new Error( `Unexpected token '${token.type}'` );
        }

        this.validateJoin(document);

        // 1. 첫 라운드에 MR이 있으면 0라운드(START) 추가
        if (document.rounds.length > 0 && this.hasOperation(document.rounds[0].operations, "MR")) {
            const startOps = [
                {
                    type: "START",
                    count: 1
                }
            ];

            const colorOp =
                document.rounds[0].operations.find(
                    op => op.type === "COLOR"
                );

            if (colorOp) {

                startOps.unshift({
                    type: "COLOR",
                    value: colorOp.value
                });

            }
            document.rounds.unshift({
                round: {
                    value: 0
                },
                operations: startOps,
                expectedCount: 1
            });
        }

        // 2. 마지막 라운드에 CLS가 있으면 (마지막 라운드 번호 + 1)에 END 추가
        if (document.rounds.length > 0) {
            const lastRound = document.rounds[document.rounds.length - 1];

            if (this.hasOperation(lastRound.operations, "CLS")) {
                // 단일 라운드면 value, 범위 라운드(예: 12-14)면 end 기준
                const lastNum = lastRound.round.end ?? lastRound.round.value;

                document.rounds.push({
                    round: {
                        value: Number(lastNum) + 1
                    },
                    operations: [
                        {
                            type: "END",
                            count: 1
                        }
                    ],
                    expectedCount: 1
                });
            }
        }

        return document;
    }

    validateJoin(document) {
        const joinedRounds = document.rounds.filter(
            round => this.hasOperation(round.operations, "JLEG")
        );

        if (!document.join) {
            if (joinedRounds.length > 0) {
                throw new Error("JLEG requires an @join declaration");
            }
            return;
        }

        const { left, right, chainCount } = document.join;
        if (
            !left ||
            !right ||
            left.attachment === right.attachment ||
            !Number.isInteger(left.count) ||
            left.count < 3 ||
            !Number.isInteger(right.count) ||
            right.count < 3 ||
            !Number.isInteger(chainCount) ||
            chainCount < 1
        ) {
            throw new Error(
                "@join requires two distinct attachment loops of at least 3 stitches and a positive chain count"
            );
        }

        const firstRound = document.rounds[0];
        const expectedCount =
            left.count + right.count + chainCount * 2;
        if (
            document.rounds.length === 0 ||
            firstRound.round.value !== 1 ||
            firstRound.operations.length !== 1 ||
            firstRound.operations[0].type !== "JLEG" ||
            firstRound.expectedCount !== expectedCount ||
            joinedRounds.length !== 1
        ) {
            throw new Error(
                `@join requires R1: JLEG = ${expectedCount} as the first round`
            );
        }
    }

        // 첫 라운드의 operations 안에 MR이 있는지 검사 (그룹 내부까지 탐색)
    hasMR(operations) {
        if (!Array.isArray(operations)) return false;

        return operations.some(op => {
            if (op.type === "MR") return true;
            if (op.type === "GROUP") return this.hasMR(op.operations);
            return false;
        });
    }

        // operations 배열(그룹 내부 포함)에 특정 타입(MR, CLS 등)이 있는지 재귀 탐색
    hasOperation(operations, targetType) {
        if (!Array.isArray(operations)) return false;

        return operations.some(op => {
            if (op.type === targetType) return true;
            if (op.type === "GROUP") return this.hasOperation(op.operations, targetType);
            return false;
        });
    }


    // ========
    parseRound() {
        let round;
        const range = this.match("ROUND_RANGE");

        if (range) {
            round = {
                start: range.start,
                end: range.end
            };
        } else {
            round = {
                value: this.expect("ROUND").value
            };
        }

        this.expect("COLON");
        const operations = this.parseOperationList();

        this.expect("EQUAL");
        const expectedCount = this.expect("NUMBER").value;

        return {
            round,
            operations,
            expectedCount
        };
    }
    // =====
    parseOperationList() {
        const operations = [];

        while ( this.current() && this.current().type !== "EQUAL" && this.current().type !== "RPAREN" ) {
            operations.push( this.parseOperation() );
            this.match("COMMA");
        }

        return operations;
    }
    // ====
    parseOperation() {
        const token = this.current();

        switch (token.type) {
            case "LPAREN":
                return this.parseGroup();

            case "CH":
            case "SK":
            case "SLST":
            case "SC":
            case "INC":
            case "DEC":
            case "MR":
            case "HDC":
            case "DC":
            case "TR":
            case "DTR":
            case "BOB":
            case "POP":
                return this.parseCommand();

            case "SC3":
                this.advance();
                return {
                    type: "SC3",
                    count: 3
                };

            case "JLEG":
                this.advance();
                return {
                    type: "JLEG"
                };

            case "COLOR":
            case "ATTACH":
            case "FO":
            case "CLS":
                return this.advance();
        }

        throw new Error(
            `unknown token '${token.type}'`
        );
    }
    // =======
    parseCommand() {
        const token = this.advance();
        let count = 1;

        if ( this.current()?.type === "NUMBER" ) {
            count = this.advance().value;
        }

        return {
            type: token.type,
            count
        };
    }
    // =====
    parseGroup() {
        this.expect("LPAREN");
        const operations = this.parseOperationList();
        this.expect("RPAREN");

        this.expect("STAR");

        const repeat = this.expect("NUMBER");

        return {
            type: "GROUP",
            repeat: repeat.value,
            operations
        };
    }
}

window.AmiParser = AmiParser;