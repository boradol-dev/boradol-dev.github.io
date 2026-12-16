class StitchGeometryBuilder {
    build(graph) {
        const rounds = this.groupByRound( graph.stitches );
        const roundNumbers = Array.from( rounds.keys() ).sort( (a, b) => a - b );
        const LAYER_HEIGHT = 20;

        roundNumbers.forEach( ( roundNumber, layerIndex ) => {
                const stitches = rounds.get( roundNumber );
                this.layoutRound(
                    stitches,
                    layerIndex,
                    LAYER_HEIGHT,
                    graph
                );
            }
        );

        this.positionConstraintNodes( graph );

        return graph;
    }

    groupByRound( stitches ) {
        const rounds = new Map();

        for ( const stitch of stitches ) {
            if ( !rounds.has( stitch.round ) ) {
                rounds.set( stitch.round, [] );
            }

            rounds.get( stitch.round ).push( stitch );
        }

        return rounds;
    }

    layoutRound( stitches, layerIndex, layerHeight, graph ) {
        if ( stitches.some( stitch => stitch.chainAnchorIndex !== undefined ) ) {
            this.layoutOvalFoundation(
                stitches,
                layerIndex,
                layerHeight,
                graph
            );
            return;
        }

        if ( graph.isOvalFoundation ) {
            this.layoutOvalRound(
                stitches,
                layerIndex,
                layerHeight,
                graph
            );
            return;
        }

        const count = stitches.length;
        const scale = 20;
        const radius = ( count / (Math.PI * 2) ) * scale;

        for ( let i = 0; i < count; i++ ) {
            const stitch = stitches[i];
            const angle = (Math.PI * 2 * i) / count;

            stitch.x = Math.cos( angle ) * radius;
            stitch.z = Math.sin( angle ) * radius;
            stitch.y = -( layerIndex * layerHeight );
        }
    }

    layoutOvalRound( stitches, layerIndex, layerHeight, graph ) {
        const count = stitches.length;
        const scale = Math.sqrt( count / 24 );
        const xRadius = 58 * scale;
        const zRadius = 22 * scale;
        const firstRound =
            graph.rounds.find( round => round.round === 1 );
        const firstStitch =
            firstRound &&
            graph.stitches.find(
                stitch =>
                    stitch.id === firstRound.stitchIds[0]
            );
        const startAngle = firstStitch
            ? Math.atan2(
                firstStitch.z / zRadius,
                firstStitch.x / xRadius
            )
            : Math.PI;
        const perimeter = [];
        const sampleCount = 360;
        let totalLength = 0;
        let previousPoint = null;

        for ( let i = 0; i <= sampleCount; i++ ) {
            const angle =
                startAngle + (Math.PI * 2 * i) / sampleCount;
            const point = {
                x: Math.cos(angle) * xRadius,
                z: Math.sin(angle) * zRadius
            };

            if (previousPoint) {
                const dx = point.x - previousPoint.x;
                const dz = point.z - previousPoint.z;
                totalLength += Math.sqrt(dx * dx + dz * dz);
            }

            perimeter.push({
                ...point,
                length: totalLength
            });
            previousPoint = point;
        }

        for ( let i = 0; i < count; i++ ) {
            const stitch = stitches[i];
            const targetLength =
                totalLength * i / count;
            let segment = 1;

            while (
                segment < perimeter.length - 1 &&
                perimeter[segment].length < targetLength
            ) {
                segment++;
            }

            const start = perimeter[segment - 1];
            const end = perimeter[segment];
            const segmentLength = end.length - start.length;
            const ratio = segmentLength === 0
                ? 0
                : (targetLength - start.length) / segmentLength;

            stitch.x = start.x + (end.x - start.x) * ratio;
            stitch.z = start.z + (end.z - start.z) * ratio;
            stitch.y = -( layerIndex * layerHeight );
        }
    }

    layoutOvalFoundation( stitches, layerIndex, layerHeight, graph ) {
        const chainNodes =
            graph.chainNodes
                ?.map(
                    chainNode =>
                        graph.stitches.find(
                            stitch =>
                                stitch.id === chainNode.stitchId
                        )
                )
                .filter(
                    stitch =>
                        stitch
                ) || [];

        chainNodes.forEach( ( stitch, index ) => {
            const chainIndex =
                index + 1;

            stitch.x = -60 + (chainIndex - 1) * 20;
            stitch.z = 0;

            stitch.y = -( layerIndex * layerHeight );
        });

        const chainPositionByIndex = new Map(
            graph.chainNodes.map(
                node => [
                    node.index,
                    graph.stitches.find(
                        stitch =>
                            stitch.id === node.stitchId
                    )
                ]
            )
        );

        stitches.forEach( stitch => {
            if (
                stitch.type === "CHAIN" ||
                stitch.chainAnchorIndex === undefined
            ) {
                return;
            }

            const anchor = chainPositionByIndex.get(
                stitch.chainAnchorIndex
            );

            if (!anchor) {
                throw new Error(
                    `Missing chain anchor ${stitch.chainAnchorIndex}`
                );
            }

            let x = anchor.x;
            let z = stitch.chainSide === "back" ? 12 : -12;

            if (
                stitch.type === "SC3" &&
                stitch.chainAnchorIndex === 6
            ) {
                const endpointPositions = [
                    { x: -8, z: -12 },
                    { x: 8, z: -8 },
                    { x: 8, z: 8 }
                ];
                const offset =
                    endpointPositions[stitch.chainClusterIndex];

                x += offset.x;
                z = offset.z;
            }

            if (
                stitch.type === "INC" &&
                stitch.chainAnchorIndex === 2
            ) {
                const startPositions = [
                    { x: -8, z: 8 },
                    { x: -8, z: -8 }
                ];
                const offset =
                    startPositions[stitch.chainClusterIndex];

                x += offset.x;
                z = offset.z;
            }

            stitch.x = x;
            stitch.z = z;
            stitch.y = -( layerIndex * layerHeight );
        });
    }

    positionConstraintNodes( graph ) {
        if ( !graph.constraintNodes || graph.constraintNodes.length === 0 ) {
            return;
        }

        graph.constraintNodes.forEach(
            node => { 
                const center = this.getRoundCenter( graph, node.round );

                if ( !center ) {
                    return;
                }

                node.x = center.x;
                node.y = center.y;
                node.z = center.z;
            }
        );
    }

    getRoundCenter( graph, roundNumber ) {
        const round = graph.rounds.find(
                round => round.round === roundNumber
            );

        if ( !round ) {
            return null;
        }

        const stitchMap = new Map();

        graph.stitches.forEach(
            stitch => {
                stitchMap.set(
                    stitch.id,
                    stitch
                );
            }
        );

        let x = 0;
        let y = 0;
        let z = 0;

        round.stitchIds.forEach(
            stitchId => {
                const stitch = stitchMap.get( stitchId );

                if ( !stitch ) {
                    return;
                }

                x += stitch.x;
                y += stitch.y;
                z += stitch.z;
            }
        );

        const count = round.stitchIds.length;

        if ( count === 0 ) {
            return null;
        }

        return {
            x: x / count,
            y: y / count,
            z: z / count
        };
    }
}

window.StitchGeometryBuilder = StitchGeometryBuilder;