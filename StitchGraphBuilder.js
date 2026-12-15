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

            roundEdges: [],
            parentEdges: [],
            
            constraintNodes: [],
            constraintEdges: [],
            anchorNodeId:null,

            attachments: []
        };

        if ( graph.mount ) {
            const mountId = `MOUNT_${graph.mount.round}`;
            graph.constraintNodes.push({
                id: mountId,
                type: "MOUNT",
                round: graph.mount.round
            });

            graph.anchorNodeId = mountId;
        }

        let previousRound = [];

        for (const roundNode of document.rounds) {
            if ( roundNode.round.start !== undefined ) {
                for ( let round = roundNode.round.start; round <= roundNode.round.end; round++ ) {
                    previousRound = this.buildRound(
                            round,
                            roundNode.operations,
                            previousRound,
                            graph
                        );
                }

            } else {
                previousRound = this.buildRound(
                        roundNode.round.value,
                        roundNode.operations,
                        previousRound,
                        graph
                    );
            }
        }

        return graph;
    }

    buildRound( roundNumber, operations, previousRound, graph ) {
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

                    stitch.bubbleRadius = 8;

                    graph.stitches.push( stitch );
                    currentRound.push( stitch );
                    graph.parentEdges.push({
                        from: parent.id,
                        to: stitch.id,
                        type: "BOB"
                    });
                }
                break;

            case "INC":
                for ( let i = 0; i < op.count; i++ ) {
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