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

        // head
        if ( this.current()?.type === "IDENTIFIER" ) {
            document.part = this.advance().value;
        } else {
            throw new Error("Part name expected");
        }

        // @part head
        if (this.current()?.type === "PART_START") {
            return this.parseProject(document);
        }

        // head
        // body
        // ear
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
                document.mount = typeof token.value === "number"
                    ? { round: token.value }
                    : { anchor: token.value };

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

        this.normalizeRounds(document.rounds);

        return document;
    }

    parseProject(document) {
        document.projectParts = [];

        while (this.current()) {
            if (this.current().type !== "PART_START") {
                throw new Error(
                    `Expected '@part' but got '${this.current().type}'`
                );
            }

            const name = this.advance().value;
            document.projectParts.push(this.parseProjectPart(name));
        }

        if (document.projectParts.length === 0) {
            throw new Error("A project must contain at least one @part");
        }

        const partNames = document.projectParts.map(part => part.part);
        if (new Set(partNames).size !== partNames.length) {
            throw new Error("Project part names must be unique");
        }
        this.validateProjectAttachments(document.projectParts);

        return document;
    }

    parseProjectPart(name) {
        const part = {
            part: name,
            mount: null,
            join: null,
            joinLegs: null,
            legBranches: [],
            rounds: []
        };

        while (this.current() && this.current().type !== "PART_END") {
            const token = this.current();

            if (token.type === "PART_START") {
                throw new Error("Nested @part sections are not allowed");
            }

            if (token.type === "LEG_START") {
                if (part.joinLegs || part.rounds.length > 0) {
                    throw new Error(
                        "@leg branches must appear before @join-legs and the body rounds"
                    );
                }
                part.legBranches.push(
                    this.parseLegBranch(this.advance().value)
                );
                continue;
            }

            if (token.type === "JOIN_LEGS") {
                if (part.joinLegs || part.rounds.length > 0) {
                    throw new Error(
                        "@join-legs must appear once before the body rounds"
                    );
                }

                part.joinLegs = this.advance().value;
                continue;
            }

            if (token.type === "ROUND" || token.type === "ROUND_RANGE") {
                part.rounds.push(this.parseRound());
                continue;
            }

            if (token.type === "MOUNT") {
                if (part.mount) {
                    throw new Error("Only one @mount is allowed per @part");
                }

                const mountValue = this.advance().value;
                part.mount = typeof mountValue === "number"
                    ? { round: mountValue }
                    : { anchor: mountValue };
                continue;
            }

            if (token.type === "JOIN_FOUNDATION") {
                if (part.rounds.length > 0 || part.join) {
                    throw new Error(
                        "@join must appear once before the first round"
                    );
                }

                part.join = this.advance().value;
                continue;
            }

            throw new Error(
                `Unexpected token '${token.type}' in @part ${name}`
            );
        }

        if (!this.match("PART_END")) {
            throw new Error(`Missing @endpart for @part ${name}`);
        }
        if (part.rounds.length === 0 && part.legBranches.length === 0) {
            throw new Error(`@part ${name} must contain rounds`);
        }

        if (part.legBranches.length > 0 || part.joinLegs) {
            this.validateJoinedLegPart(part);
        }
        if (part.join) {
            this.validateJoin(part);
        }

        for (const branch of part.legBranches) {
            this.normalizeRounds(branch.rounds);
        }
        this.normalizeRounds(part.rounds);

        return part;
    }

    validateProjectAttachments(parts) {
        const partNames = new Set(parts.map(part => part.part));
        const visitOperations = operations => {
            for (const operation of operations) {
                if (operation.type === "GROUP") {
                    visitOperations(operation.operations);
                    continue;
                }
                if (operation.type !== "ATTACH") {
                    continue;
                }

                const childPart = operation.value.split(":")[0];
                if (/\.(png|jpe?g|webp)$/i.test(childPart)) {
                    continue;
                }
                if (!partNames.has(childPart)) {
                    throw new Error(
                        `Attachment '${operation.value}' references missing @part '${childPart}'`
                    );
                }
            }
        };

        for (const part of parts) {
            for (const round of part.rounds) {
                visitOperations(round.operations);
            }
            for (const branch of part.legBranches) {
                for (const round of branch.rounds) {
                    visitOperations(round.operations);
                }
            }
        }
    }

    parseLegBranch(name) {
        const branch = {
            name,
            rounds: []
        };

        while (this.current() && this.current().type !== "LEG_END") {
            const token = this.current();
            if (token.type !== "ROUND" && token.type !== "ROUND_RANGE") {
                throw new Error(
                    `Expected a leg round or @endleg but got '${token.type}'`
                );
            }

            branch.rounds.push(this.parseRound());
        }

        if (!this.match("LEG_END")) {
            throw new Error(`Missing @endleg for leg ${name}`);
        }
        if (branch.rounds.length === 0) {
            throw new Error(`Leg ${name} must contain at least one round`);
        }

        return branch;
    }

    validateJoinedLegPart(part) {
        const config = part.joinLegs;
        if (!config || part.legBranches.length !== 2) {
            throw new Error(
                "@join-legs requires exactly two @leg branches"
            );
        }

        const leftBranch = part.legBranches.find(branch => branch.name === "a");
        const rightBranch = part.legBranches.find(branch => branch.name === "b");
        if (
            !leftBranch ||
            !rightBranch ||
            config.leftCount < 3 ||
            config.rightCount < 3 ||
            config.chainCount < 1
        ) {
            throw new Error(
                "@join-legs requires @leg a, @leg b, two loops of at least 3 stitches, and a positive chain count"
            );
        }

        const lastCount = branch => {
            const lastRound = branch.rounds[branch.rounds.length - 1];
            return lastRound.expectedCount;
        };
        if (
            lastCount(leftBranch) !== config.leftCount ||
            lastCount(rightBranch) !== config.rightCount
        ) {
            throw new Error(
                "@join-legs counts must match the final stitch counts of both leg branches"
            );
        }

        const joinedRounds = part.rounds.filter(
            round => this.hasOperation(round.operations, "JLEG")
        );
        const firstRound = part.rounds[0];
        const stitchOps = firstRound?.operations.filter(
            op => op.type !== "COLOR"
        ) ?? [];
        const expectedCount =
            config.leftCount + config.rightCount + config.chainCount * 2;
        if (
            !firstRound ||
            firstRound.round.value !== 1 ||
            stitchOps.length !== 1 ||
            stitchOps[0].type !== "JLEG" ||
            firstRound.expectedCount !== expectedCount ||
            joinedRounds.length !== 1
        ) {
            throw new Error(
                `@join-legs requires R1: JLEG = ${expectedCount} as the first body round`
            );
        }
    }

    normalizeRounds(rounds) {
        if (
            rounds.length > 0 &&
            this.hasOperation(rounds[0].operations, "MR")
        ) {
            const startOps = [
                {
                    type: "START",
                    count: 1
                }
            ];
            const colorOp =
                rounds[0].operations.find(op => op.type === "COLOR");
            if (colorOp) {
                startOps.unshift({
                    type: "COLOR",
                    value: colorOp.value
                });
            }

            rounds.unshift({
                round: {
                    value: 0
                },
                operations: startOps,
                expectedCount: 1
            });
        }

        if (rounds.length > 0) {
            const lastRound = rounds[rounds.length - 1];
            if (this.hasOperation(lastRound.operations, "CLS")) {
                const lastNumber =
                    lastRound.round.end ?? lastRound.round.value;
                rounds.push({
                    round: {
                        value: Number(lastNumber) + 1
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
        const stitchOps = firstRound?.operations.filter(
            op => op.type !== "COLOR"
        ) ?? [];
        const expectedCount =
            left.count + right.count + chainCount * 2;
        if (
            document.rounds.length === 0 ||
            firstRound.round.value !== 1 ||
            stitchOps.length !== 1 ||
            stitchOps[0].type !== "JLEG" ||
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

            case "JLEG":
                this.advance();
                return {
                    type: "JLEG"
                };

            case "COLOR":
            case "ATTACH":
            case "FO":
            case "CLS":
            case "FCLS":
                return this.advance();
        }

        throw new Error(
            `unknown token '${token.type}'`
        );
    }
    // =======
    parseCommand() {
        const token = this.advance();

        // SC(3), DC(4)만 CLUSTER로 처리
        if (
            this.current()?.type === "LPAREN" &&
            this.tokens[this.pos + 1]?.type === "NUMBER"
        ) {
            this.expect("LPAREN");

            const count = this.expect("NUMBER").value;

            this.expect("RPAREN");

            if (count < 2) {
                throw new Error( `${token.type}(n) requires n >= 2` );
            }

            return {
                type: "CLUSTER",
                stitchType: token.type,
                count
            };
        }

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