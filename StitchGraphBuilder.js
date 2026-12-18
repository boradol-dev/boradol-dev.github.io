class StitchGraphBuilder {
    constructor() {
        this.nextId = 1;
        this.color = "white";
    }

    build(document) {
        this.nextId = 1;
        this.color = "white";

        const graph = {
            part: document.part,
            mount: document.mount,
            lastRound: null,

            stitches: [],
            rounds: [],
            isChainPanel: false,
            openSurface: false,

            roundEdges: [],
            parentEdges: [],
            chainNodes: [],
            chainStitchIds: [],
            chainCursor: null,
            chainDirection: null,
            isOvalFoundation: false,
            joinFoundation: document.join
                ? {
                    ...document.join,
                    chainAnchors: [],
                    anchors: null,
                    stitches: null,
                    bodyRound: 1
                }
                : document.joinLegs
                    ? {
                        left: {
                            count: document.joinLegs.leftCount
                        },
                        right: {
                            count: document.joinLegs.rightCount
                        },
                        chainCount: document.joinLegs.chainCount,
                        chainAnchors: [],
                        anchors: null,
                        stitches: null,
                        integratedLegs: true
                    }
                    : null,
            
            constraintNodes: [],
            constraintEdges: [],
            anchorNodeId:null,

            attachments: []
        };

        if ( graph.mount?.round !== undefined ) {
            const mountId = `MOUNT_${graph.mount.round}`;
            graph.constraintNodes.push({
                id: mountId,
                type: "MOUNT",
                round: graph.mount.round
            });

            graph.anchorNodeId = mountId;
        }

        if (document.legBranches && document.legBranches.length > 0) {
            this.buildLegBranches(document, graph);
        }

        let previousRound = [];

        for (const roundNode of document.rounds) {
            if ( roundNode.round.start !== undefined ) {
                for ( let round = roundNode.round.start; round <= roundNode.round.end; round++ ) {
                    previousRound = this.buildRound(
                            this.getBodyRoundNumber(round, graph),
                            roundNode.operations,
                            previousRound,
                            graph,
                            roundNode.expectedCount
                        );
                }

            } else {
                previousRound = this.buildRound(
                        this.getBodyRoundNumber(
                            roundNode.round.value,
                            graph
                        ),
                        roundNode.operations,
                        previousRound,
                        graph,
                        roundNode.expectedCount
                    );
            }
        }

        if (graph.mount?.anchor === "start" && !graph.isChainPanel) {
            throw new Error("@mount start requires a CH chain foundation");
        }

        return graph;
    }

    buildLegBranches(document, graph) {
        const branchResults = new Map();
        let lastLegRound = 0;

        for (const branch of document.legBranches) {
            this.color = "white";
            let previousRound = [];

            for (const roundNode of branch.rounds) {
                const startRound =
                    roundNode.round.start ?? roundNode.round.value;
                const endRound =
                    roundNode.round.end ?? roundNode.round.value;

                for (
                    let localRound = startRound;
                    localRound <= endRound;
                    localRound++
                ) {
                    previousRound = this.buildRound(
                        localRound,
                        roundNode.operations,
                        previousRound,
                        graph,
                        roundNode.expectedCount
                    );
                    previousRound.forEach(stitch => {
                        stitch.legBranch = branch.name;
                    });
                }
            }

            if (previousRound.length === 0) {
                throw new Error(
                    `Leg branch '${branch.name}' did not create a terminal round`
                );
            }

            const lastRoundNode = branch.rounds[branch.rounds.length - 1];
            const terminalRound =
                lastRoundNode.round.end ?? lastRoundNode.round.value;
            lastLegRound = Math.max(lastLegRound, terminalRound);
            branchResults.set(branch.name, {
                round: terminalRound,
                stitches: previousRound
            });
        }
        this.color = "white";

        const left = branchResults.get("a");
        const right = branchResults.get("b");
        if (!left || !right || left.round !== right.round) {
            throw new Error(
                "Both leg branches must end on the same numbered round"
            );
        }
        if (
            left.stitches.length !== graph.joinFoundation.left.count ||
            right.stitches.length !== graph.joinFoundation.right.count
        ) {
            throw new Error(
                "Leg terminal stitch counts do not match @join-legs"
            );
        }

        left.stitches.forEach(stitch => {
            stitch.joinFoundationBase = true;
        });
        right.stitches.forEach(stitch => {
            stitch.joinFoundationBase = true;
        });

        graph.joinFoundation.anchors = {
            left: left.stitches.map(stitch => stitch.id),
            chain: [],
            right: right.stitches.map(stitch => stitch.id)
        };
        graph.joinFoundation.legRoundCount = lastLegRound;
        graph.joinFoundation.bodyRound = lastLegRound + 1;

        if (graph.mount) {
            graph.mount.round += lastLegRound;
            graph.constraintNodes.forEach(node => {
                if (node.type === "MOUNT") {
                    node.round = graph.mount.round;
                }
            });
        }
    }

    getBodyRoundNumber(roundNumber, graph) {
        if (!graph.joinFoundation?.integratedLegs) {
            return roundNumber;
        }

        return graph.joinFoundation.bodyRound + roundNumber - 1;
    }

    buildRound( roundNumber, operations, previousRound, graph, expectedCount ) {
        const currentRound = [];
        let parentIndex = 0;

        for (const op of operations) {
            parentIndex = this.processOperation(
                    op,
                    roundNumber,
                    previousRound,
                    currentRound,
                    graph,
                    parentIndex
                );
        }

        if ( graph.isOvalFoundation && graph.chainCursor !== null ) {
            graph.chainCursor = null;
            graph.chainDirection = null;
        }

        if (
            expectedCount !== undefined &&
            currentRound.length !== expectedCount
        ) {
            throw new Error(
                `Round ${roundNumber} created ${currentRound.length} stitches; expected ${expectedCount}`
            );
        }

        this.createRoundEdges( currentRound, graph );

        graph.rounds.push({
            round: roundNumber,
            stitchIds: currentRound.map( stitch => stitch.id )
        });

        graph.lastRound = roundNumber;

        return currentRound;
    }

    processOperation( op, roundNumber, previousRound, currentRound, graph, parentIndex ) {
        if ( op.type === "GROUP" ) {
            for ( let i = 0; i < op.repeat; i++ ) {
                for ( const child of op.operations ) {
                    parentIndex = this.processOperation(
                            child,
                            roundNumber,
                            previousRound,
                            currentRound,
                            graph,
                            parentIndex
                        );
                }
            }

            return parentIndex;
        }

        switch(op.type) {
            case "START":
                const stitch = this.createStitch( roundNumber, "START", [] );
                graph.stitches.push( stitch );
                currentRound.push( stitch );
                break;

            case "MR":
                const parent = previousRound[ parentIndex++ ];
                for ( let i = 0; i < op.count; i++ ) {
                    if (!parent) {
                        console.error(
                            "MR Parent Missing",
                            {
                                roundNumber,
                                parentIndex,
                                previousRound
                            }
                        );
                    }

                    const stitch = this.createStitch( roundNumber, "MR", [ parent.id ] );

                    graph.stitches.push( stitch );
                    currentRound.push( stitch );
                    graph.parentEdges.push({
                        from: parent.id,
                        to: stitch.id,
                        type: "MR"
                    });
                }
                break;

            case "JLEG":
                if (
                    !graph.joinFoundation ||
                    roundNumber !== graph.joinFoundation.bodyRound ||
                    previousRound.length !== 0 ||
                    currentRound.length !== 0
                ) {
                    throw new Error(
                        "JLEG can only create the first round of a declared joined-leg foundation"
                    );
                }

                this.createJoinedLegRound(
                    roundNumber,
                    graph,
                    currentRound
                );
                break;

            case "END":
                const ids = previousRound.map(item => item.id);
                const stitchEnd = this.createStitch(
                            roundNumber,
                            "END",
                            ids
                        );
                graph.stitches.push( stitchEnd );
                currentRound.push( stitchEnd );

                for ( let i = 0; i < previousRound.length; i++ ) {
                    const left = previousRound[ parentIndex++ ];
                    
                    graph.parentEdges.push({
                        from: left.id,
                        to: stitchEnd.id,
                        type: "END"
                    });

                }
                break;

            case "SC":
                for ( let i = 0; i < op.count; i++ ) {
                    if ( graph.chainCursor !== null ) {
                        const anchor = graph.chainCursor;
                        const chainNode =
                            graph.chainNodes.find(
                                node =>
                                    node.index === anchor
                            );

                        if ( graph.chainDirection === "reverse" ) {
                            graph.chainCursor--;
                        } else {
                            graph.chainCursor++;
                        }

                        const stitch = this.createStitch(
                            roundNumber,
                            "SC",
                            chainNode ? [chainNode.stitchId] : []
                        );

                        stitch.chainAnchorIndex = anchor;
                        stitch.chainSide =
                            graph.chainDirection === "reverse"
                                ? "back"
                                : "front";

                        graph.stitches.push( stitch );
                        currentRound.push( stitch );
                        if (chainNode) {
                            graph.parentEdges.push({
                                from: chainNode.stitchId,
                                to: stitch.id,
                                type: "SC"
                            });
                        }
                        continue;
                    }

                    const parent = previousRound[ parentIndex++ ];
                    if (!parent) {
                        console.error(
                            "SC Parent Missing",
                            {
                                roundNumber,
                                parentIndex,
                                previousRound
                            }
                        );
                    }

                    const stitch = this.createStitch( roundNumber, "SC", [ parent.id ] );

                    graph.stitches.push( stitch );
                    currentRound.push( stitch );
                    graph.parentEdges.push({
                        from: parent.id,
                        to: stitch.id,
                        type: "SC"
                    });
                }
                break;

            case "BOB":
                for ( let i = 0; i < op.count; i++ ) {
                    const parent = previousRound[ parentIndex++ ];

                    if (!parent) {
                        console.error(
                            "BOB Parent Missing",
                            {
                                roundNumber,
                                parentIndex,
                                previousRound
                            }
                        );
                        continue;
                    }

                    const stitch = this.createStitch(
                        roundNumber,
                        "BOB",
                        [ parent.id ]
                    );

                    stitch.bubbleRadius = 20;

                    graph.stitches.push( stitch );
                    currentRound.push( stitch );
                    graph.parentEdges.push({
                        from: parent.id,
                        to: stitch.id,
                        type: "BOB"
                    });
                }
                break;

            case "HDC":
            case "DC":
                for (let i = 0; i < op.count; i++) {
                    if (graph.chainCursor !== null) {
                        const isTurnCluster =
                            graph.isChainPanel &&
                            graph.chainDirection === "forward" &&
                            graph.chainCursor === graph.chainNodes.length &&
                            op.count > 1;
                        const anchor = graph.chainCursor;
                        const chainNode = graph.chainNodes.find(
                            node => node.index === anchor
                        );

                        if (!chainNode) {
                            throw new Error(
                                `Missing chain anchor ${anchor} for ${op.type}`
                            );
                        }

                        const stitch = this.createStitch(
                            roundNumber,
                            op.type,
                            [chainNode.stitchId],
                            isTurnCluster ? i : 0
                        );
                        stitch.chainAnchorIndex = anchor;
                        stitch.chainSide = isTurnCluster
                            ? "tip"
                            : graph.chainDirection === "reverse"
                                ? "back"
                                : "front";
                        if (isTurnCluster) {
                            stitch.chainClusterIndex = i;
                            stitch.chainClusterCount = op.count;
                        }

                        graph.stitches.push(stitch);
                        currentRound.push(stitch);
                        graph.parentEdges.push({
                            from: chainNode.stitchId,
                            to: stitch.id,
                            type: op.type
                        });

                        if (isTurnCluster) {
                            if (i === op.count - 1) {
                                graph.chainCursor--;
                                graph.chainDirection = "reverse";
                            }
                        } else if (graph.chainDirection === "reverse") {
                            graph.chainCursor--;
                        } else {
                            graph.chainCursor++;
                        }
                        continue;
                    }

                    const parent = previousRound[parentIndex++];
                    if (!parent) {
                        throw new Error(
                            `${op.type} has no parent stitch in round ${roundNumber}`
                        );
                    }

                    const stitch = this.createStitch(
                        roundNumber,
                        op.type,
                        [parent.id]
                    );
                    graph.stitches.push(stitch);
                    currentRound.push(stitch);
                    graph.parentEdges.push({
                        from: parent.id,
                        to: stitch.id,
                        type: op.type
                    });
                }
                break;

            case "CH":
                graph.chainNodes = [];
                graph.isOvalFoundation = true;
                graph.isChainPanel = graph.mount?.anchor === "start";
                graph.openSurface = graph.isChainPanel;
                graph.chainStitchIds = [];

                for ( let i = 1; i <= op.count; i++ ) {
                    const nodeId = `CHAIN_${i}`;
                    const chainStitch = this.createStitch(
                        roundNumber,
                        "CHAIN",
                        []
                    );
                    chainStitch.fixed = true;

                    graph.chainNodes.push({
                        id: nodeId,
                        index: i,
                        stitchId: chainStitch.id
                    });
                    graph.chainStitchIds.push( chainStitch.id );
                    graph.stitches.push( chainStitch );
                }

                for ( let i = 1; i < graph.chainNodes.length - 1; i++ ) {
                    graph.roundEdges.push({
                        from: graph.chainNodes[i].stitchId,
                        to: graph.chainNodes[i + 1].stitchId,
                        type: "CHAIN"
                    });
                }

                graph.chainCursor = 1;
                graph.chainDirection = "forward";
                break;

            case "SK":
                if ( graph.chainCursor !== null ) {
                    graph.chainCursor += op.count;
                }
                break;

            case "SC3":
                for ( let i = 0; i < op.count; i++ ) {
                    const chainNode =
                        graph.chainNodes.find(
                            node =>
                                node.index === graph.chainCursor
                        );
                    const stitch = this.createStitch(
                        roundNumber,
                        "SC3",
                        chainNode ? [chainNode.stitchId] : []
                    );

                    stitch.chainAnchorIndex =
                        graph.chainCursor;
                    stitch.chainClusterIndex = i;
                    stitch.chainSide = "front";

                    graph.stitches.push( stitch );
                    currentRound.push( stitch );
                    if (chainNode) {
                        graph.parentEdges.push({
                            from: chainNode.stitchId,
                            to: stitch.id,
                            type: "SC3"
                        });
                    }
                }

                if ( graph.chainCursor !== null ) {
                    graph.chainCursor--;
                    graph.chainDirection = "reverse";
                }
                break;

            case "INC":
                for ( let i = 0; i < op.count; i++ ) {
                    if ( graph.chainCursor !== null ) {
                        const anchor = graph.chainCursor;
                        const chainNode =
                            graph.chainNodes.find(
                                node =>
                                    node.index === anchor
                            );

                        for ( let j = 0; j < 2; j++ ) {
                            const stitch = this.createStitch(
                                roundNumber,
                                "INC",
                                chainNode ? [chainNode.stitchId] : [],
                                j
                            );

                            stitch.chainAnchorIndex = anchor;
                            stitch.chainClusterIndex = j;
                            stitch.chainSide = "back";

                            graph.stitches.push( stitch );
                            currentRound.push( stitch );
                            if (chainNode) {
                                graph.parentEdges.push({
                                    from: chainNode.stitchId,
                                    to: stitch.id,
                                    type: "INC"
                                });
                            }
                        }
                        continue;
                    }

                    const parent = previousRound[ parentIndex++ ];

                    for ( let j = 0; j < 2; j++ ) {
                        const stitch = this.createStitch(
                                roundNumber,
                                "INC",
                                [ parent.id ],
                                j
                            );

                        graph.stitches.push( stitch );
                        currentRound.push( stitch );
                        graph.parentEdges.push({
                            from: parent.id,
                            to: stitch.id,
                            type: "INC"
                        });
                    }
                }
                break;

            case "DEC":
                for ( let i = 0; i < op.count; i++ ) {
                    const left = previousRound[ parentIndex++ ];
                    const right = previousRound[ parentIndex++ ];
                    const stitch = this.createStitch(
                            roundNumber,
                            "DEC",
                            [
                                left.id,
                                right.id
                            ]
                        );

                    graph.stitches.push( stitch );
                    currentRound.push( stitch );

                    graph.parentEdges.push({
                        from: left.id,
                        to: stitch.id,
                        type: "DEC"
                    });

                    graph.parentEdges.push({
                        from: right.id,
                        to: stitch.id,
                        type: "DEC"
                    });
                }
                break;

            case "COLOR":
                this.color = op.value;
                break;

            case "ATTACH":
                this.processAttachment(
                    op,
                    graph,
                    currentRound
                );
                break;
        }

        return parentIndex;
    }

    createJoinedLegRound(roundNumber, graph, currentRound) {
        const foundation = graph.joinFoundation;
        if (foundation.integratedLegs) {
            this.createIntegratedLegJoin(roundNumber, graph, currentRound);
            return;
        }

        const createAnchorSegment = (name, count, type) => {
            const ids = [];

            for (let index = 0; index < count; index++) {
                const stitch = this.createStitch(
                    -1,
                    type,
                    []
                );
                stitch.joinSegment = name;
                stitch.joinIndex = index;
                stitch.joinFoundationAnchor = true;
                stitch.fixed = true;
                graph.stitches.push(stitch);
                ids.push(stitch.id);
            }

            return ids;
        };

        const leftAnchorIds =
            createAnchorSegment("left", foundation.left.count, "JOIN_LOOP");
        const chainAnchorIds =
            createAnchorSegment("chain", foundation.chainCount, "JOIN_CHAIN");
        const rightAnchorIds =
            createAnchorSegment("right", foundation.right.count, "JOIN_LOOP");

        foundation.anchors = {
            left: leftAnchorIds,
            chain: chainAnchorIds,
            right: rightAnchorIds
        };

        const leftAnchors =
            leftAnchorIds.map(id => graph.stitches.find(item => item.id === id));
        const chainAnchors =
            chainAnchorIds.map(id => graph.stitches.find(item => item.id === id));
        const rightAnchors =
            rightAnchorIds.map(id => graph.stitches.find(item => item.id === id));

        this.createRoundEdges(leftAnchors, graph);
        this.createRoundEdges(rightAnchors, graph);

        graph.parentEdges.push({
            from: leftAnchors[0].id,
            to: chainAnchors[0].id,
            type: "JOIN"
        });
        for (let index = 0; index < chainAnchors.length - 1; index++) {
            graph.parentEdges.push({
                from: chainAnchors[index].id,
                to: chainAnchors[index + 1].id,
                type: "CH"
            });
        }
        graph.parentEdges.push({
            from: chainAnchors[chainAnchors.length - 1].id,
            to: rightAnchors[0].id,
            type: "JOIN"
        });

        const createSegment = (name, parents) => {
            const ids = [];

            parents.forEach((parent, index) => {
                const stitch = this.createStitch(
                    roundNumber,
                    "JLEG",
                    [parent.id]
                );
                stitch.joinSegment = name;
                stitch.joinIndex = index;
                graph.stitches.push(stitch);
                currentRound.push(stitch);
                graph.parentEdges.push({
                    from: parent.id,
                    to: stitch.id,
                    type: "JLEG"
                });
                ids.push(stitch.id);
            });

            return ids;
        };

        const leftIds = createSegment("left", leftAnchors);
        const frontBridgeIds = createSegment("bridgeFront", chainAnchors);
        const rightIds = createSegment("right", rightAnchors);
        const backBridgeIds = createSegment(
            "bridgeBack",
            [...chainAnchors].reverse()
        );

        foundation.stitches = {
            left: leftIds,
            bridgeFront: frontBridgeIds,
            right: rightIds,
            bridgeBack: backBridgeIds
        };

        for (const leg of [
            { definition: foundation.left, stitchIds: leftAnchorIds },
            { definition: foundation.right, stitchIds: rightAnchorIds }
        ]) {
            const [type, tag] = leg.definition.attachment.split(":");
            graph.attachments.push({
                id: leg.definition.attachment,
                type,
                tag,
                stitchIds: leg.stitchIds
            });
        }
    }

    createIntegratedLegJoin(roundNumber, graph, currentRound) {
        const foundation = graph.joinFoundation;
        const stitchMap = new Map(
            graph.stitches.map(stitch => [stitch.id, stitch])
        );
        const leftAnchors =
            foundation.anchors.left.map(id => stitchMap.get(id));
        const rightAnchors =
            foundation.anchors.right.map(id => stitchMap.get(id));
        const chainAnchors = [];

        for (let index = 0; index < foundation.chainCount; index++) {
            const stitch = this.createStitch(
                -1,
                "JOIN_CHAIN",
                []
            );
            stitch.joinSegment = "chain";
            stitch.joinIndex = index;
            stitch.joinFoundationAnchor = true;
            stitch.fixed = true;
            graph.stitches.push(stitch);
            chainAnchors.push(stitch);
        }

        foundation.anchors.chain =
            chainAnchors.map(stitch => stitch.id);

        graph.parentEdges.push({
            from: leftAnchors[0].id,
            to: chainAnchors[0].id,
            type: "JOIN"
        });
        for (let index = 0; index < chainAnchors.length - 1; index++) {
            graph.parentEdges.push({
                from: chainAnchors[index].id,
                to: chainAnchors[index + 1].id,
                type: "CH"
            });
        }
        graph.parentEdges.push({
            from: chainAnchors[chainAnchors.length - 1].id,
            to: rightAnchors[0].id,
            type: "JOIN"
        });

        const createSegment = (name, parents) => {
            const ids = [];
            parents.forEach((parent, index) => {
                const stitch = this.createStitch(
                    roundNumber,
                    "JLEG",
                    [parent.id]
                );
                stitch.joinSegment = name;
                stitch.joinIndex = index;
                graph.stitches.push(stitch);
                currentRound.push(stitch);
                graph.parentEdges.push({
                    from: parent.id,
                    to: stitch.id,
                    type: "JLEG"
                });
                ids.push(stitch.id);
            });
            return ids;
        };

        foundation.stitches = {
            left: createSegment("left", leftAnchors),
            bridgeFront: createSegment("bridgeFront", chainAnchors),
            right: createSegment("right", rightAnchors),
            bridgeBack: createSegment(
                "bridgeBack",
                [...chainAnchors].reverse()
            )
        };
    }

    processAttachment( op, graph, currentRound ) {
        const target = currentRound[ currentRound.length - 1 ];

        if ( !target ) {
            return;
        }

        const parts = op.value.split(":");
        const type = parts[0];
        const tag = parts.length > 1 ? parts[1] : null;

        let attachment = graph.attachments.find(
                attachment => attachment.id === op.value
            );

        if ( !attachment ) {
            attachment = {
                id: op.value,
                type,
                tag,
                stitchIds:[]
            };

            graph.attachments.push( attachment );
        }

        attachment.stitchIds.push( target.id );
    }

    createStitch( round, type, parentIds, order=0 ) {
        return {
            id: this.nextId++,
            color: this.color,
            round,
            type,
            parentIds,
            order
        };
    }

    createRoundEdges( stitches, graph ) {
        if ( stitches.length == 1 ) {
            const current = stitches[0];
            
            graph.roundEdges.push({
                from: current.id,
                to: current.id
            });
            return;
        }
        if ( stitches.length < 2 ) {
            return;
        }

        for ( let i = 0; i < stitches.length; i++ ) {
            const current = stitches[i];
            const next = stitches[ (i + 1) % stitches.length ];
            graph.roundEdges.push({
                from: current.id,
                to: next.id
            });
        }
    }
}

window.StitchGraphBuilder = StitchGraphBuilder;