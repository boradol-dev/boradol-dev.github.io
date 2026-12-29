class StitchGeometryBuilder {
    build(graph) {
        const rounds = this.groupByRound( graph.stitches );
        const roundNumbers = Array.from( rounds.keys() ).sort( (a, b) => a - b );
        const LAYER_HEIGHT = 20;
        if (graph.joinFoundation) {
            const bodyRound =
                graph.joinFoundation.bodyRound ?? 1;
            graph.joinFoundation.bodyLayerIndex =
                roundNumbers.indexOf(bodyRound);
        }

        roundNumbers.forEach( ( roundNumber, layerIndex ) => {
                const stitches = rounds.get( roundNumber );
                if (
                    graph.joinFoundation &&
                    stitches.some(stitch => stitch.joinFoundationAnchor)
                ) {
                    this.layoutJoinedFoundation(stitches, graph);
                    return;
                }
                if (
                    graph.joinFoundation?.integratedLegs &&
                    stitches.some(stitch => stitch.legBranch !== undefined)
                ) {
                    this.layoutJoinedLegBranchRound(
                        stitches,
                        roundNumber,
                        LAYER_HEIGHT,
                        graph
                    );
                    return;
                }

                this.layoutRound(
                    stitches,
                    graph.joinFoundation
                        ? layerIndex -
                            graph.joinFoundation.bodyLayerIndex
                        : layerIndex,
                    LAYER_HEIGHT,
                    graph
                );
            }
        );

        this.positionConstraintNodes( graph );

        this.solveFlatClosures(graph);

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

    layoutJoinedFoundation(stitches, graph) {
        const foundation = graph.joinFoundation;
        const stitchMap = new Map(
            graph.stitches.map(stitch => [stitch.id, stitch])
        );
        const left = foundation.anchors.left.map(id => stitchMap.get(id));
        const right = foundation.anchors.right.map(id => stitchMap.get(id));
        const chain = foundation.anchors.chain.map(id => stitchMap.get(id));
        const spacing = 20;
        const leftRadius =
            left.length * spacing / (Math.PI * 2);
        const rightRadius =
            right.length * spacing / (Math.PI * 2);
        const bridgeLength = foundation.chainCount * spacing;
        const centerDistance =
            leftRadius + rightRadius + bridgeLength;
        const leftCenter = -centerDistance / 2;
        const rightCenter = centerDistance / 2;
        const y = 10;
        foundation.centers = {
            left: leftCenter,
            right: rightCenter
        };

        left.forEach((stitch, index) => {
            const angle = Math.PI * 2 * index / left.length;
            stitch.x = leftCenter + Math.cos(angle) * leftRadius;
            stitch.z = Math.sin(angle) * leftRadius;
            stitch.y = y;
        });

        right.forEach((stitch, index) => {
            const angle = Math.PI + Math.PI * 2 * index / right.length;
            stitch.x = rightCenter + Math.cos(angle) * rightRadius;
            stitch.z = Math.sin(angle) * rightRadius;
            stitch.y = y;
        });

        const leftJoinX = leftCenter + leftRadius;
        const rightJoinX = rightCenter - rightRadius;
        foundation.chainAnchors = chain.map((stitch, index) => {
            const ratio = (index + 1) / (chain.length + 1);
            stitch.x = leftJoinX + (rightJoinX - leftJoinX) * ratio;
            stitch.y = y;
            stitch.z = 0;

            return {
                index: index + 1,
                x: stitch.x,
                y: stitch.y,
                z: stitch.z
            };
        });
    }

    layoutJoinedLegBranchRound(stitches, roundNumber, layerHeight, graph) {
        const foundation = graph.joinFoundation;
        const spacing = 20;
        const leftRadius =
            foundation.left.count * spacing / (Math.PI * 2);
        const rightRadius =
            foundation.right.count * spacing / (Math.PI * 2);
        const bridgeLength = foundation.chainCount * spacing;
        const centerDistance =
            leftRadius + rightRadius + bridgeLength;
        const centers = {
            a: -centerDistance / 2,
            b: centerDistance / 2
        };
        const y =
            10 +
            (foundation.legRoundCount - roundNumber) * layerHeight;
        const branchGroups = new Map();

        for (const stitch of stitches) {
            if (!branchGroups.has(stitch.legBranch)) {
                branchGroups.set(stitch.legBranch, []);
            }
            branchGroups.get(stitch.legBranch).push(stitch);
        }

        for (const [branchName, branchStitches] of branchGroups) {
            const centerX = centers[branchName];
            const ring = branchStitches.filter(
                stitch => stitch.type !== "START"
            );
            if (ring.length === 0) {
                branchStitches.forEach(stitch => {
                    stitch.x = centerX;
                    stitch.y = y;
                    stitch.z = 0;
                });
                continue;
            }

            const radius = ring.length * spacing / (Math.PI * 2);
            ring.forEach((stitch, index) => {
                const angle = branchName === "a"
                    ? Math.PI * 2 * index / ring.length
                    : Math.PI + Math.PI * 2 * index / ring.length;
                stitch.x = centerX + Math.cos(angle) * radius;
                stitch.y = y;
                stitch.z = Math.sin(angle) * radius;
            });
        }
    }

    layoutRound( stitches, layerIndex, layerHeight, graph ) {
        if (graph.isChainPanel) {
            this.layoutChainPanel(stitches, layerIndex, layerHeight, graph);
            return;
        }

        if (
            graph.joinFoundation &&
            stitches.some(stitch => stitch.joinSegment !== undefined)
        ) {
            this.layoutJoinedLegRound(
                stitches,
                layerIndex,
                layerHeight,
                graph
            );
            return;
        }

        if (
            graph.joinFoundation &&
            stitches[0]?.round > 1
        ) {
            this.layoutJoinedContinuationRound(
                stitches,
                layerIndex,
                layerHeight,
                graph
            );
            return;
        }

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

    layoutChainPanel(stitches, layerIndex, layerHeight, graph) {
        const chainStartIndex = 2;
        const spacing = 20;
        const layerY = -(layerIndex * layerHeight);
        const chainPositionByIndex = new Map();

        graph.chainNodes.forEach(node => {
            const stitch = graph.stitches.find(
                item => item.id === node.stitchId
            );
            if (!stitch) {
                throw new Error(
                    `Missing chain stitch for anchor ${node.index}`
                );
            }

            stitch.x = (node.index - chainStartIndex) * spacing;
            stitch.y = layerY;
            stitch.z = 0;
            chainPositionByIndex.set(node.index, stitch);
        });

        stitches.forEach(stitch => {
            if (
                stitch.type === "CHAIN" ||
                stitch.chainAnchorIndex === undefined
            ) {
                return;
            }

            const anchor =
                chainPositionByIndex.get(stitch.chainAnchorIndex);
            if (!anchor) {
                throw new Error(
                    `Missing chain anchor ${stitch.chainAnchorIndex}`
                );
            }

            const stitchHeight = {
                SC: layerHeight * 0.5,
                HDC: layerHeight * 0.75,
                DC: layerHeight,
                TR: layerHeight * 1.25,
                DTR: layerHeight * 1.5
            }[stitch.type];
            if (stitchHeight === undefined) {
                throw new Error(
                    `Unsupported ${stitch.type} stitch in chain panel`
                );
            }

            if (stitch.chainSide === "tip") {
                const ratio =
                    stitch.chainClusterIndex /
                    (stitch.chainClusterCount - 1);
                const angle = Math.PI * ratio;
                stitch.x = anchor.x + Math.sin(angle) * stitchHeight;
                stitch.z = Math.cos(angle) * stitchHeight;
            } else {
                const side = stitch.chainSide === "back" ? -1 : 1;
                stitch.x = anchor.x;
                stitch.z = side * stitchHeight;
            }
            stitch.y = layerY;
        });
    }

    layoutJoinedLegRound(stitches, layerIndex, layerHeight, graph) {
        const foundation = graph.joinFoundation;
        const stitchMap = new Map(
            stitches.map(stitch => [stitch.id, stitch])
        );
        const segments = foundation.stitches;
        const left = segments.left.map(id => stitchMap.get(id));
        const right = segments.right.map(id => stitchMap.get(id));
        const frontBridge =
            segments.bridgeFront.map(id => stitchMap.get(id));
        const backBridge =
            segments.bridgeBack.map(id => stitchMap.get(id));

        const spacing = 20;
        const leftRadius =
            left.length * spacing / (Math.PI * 2);
        const rightRadius =
            right.length * spacing / (Math.PI * 2);
        const bridgeLength = foundation.chainCount * spacing;
        const centerDistance =
            leftRadius + rightRadius + bridgeLength;
        const leftCenter = -centerDistance / 2;
        const rightCenter = centerDistance / 2;
        const y = -(layerIndex * layerHeight);

        left.forEach((stitch, index) => {
            const angle = Math.PI * 2 * index / left.length;
            stitch.x = leftCenter + Math.cos(angle) * leftRadius;
            stitch.z = Math.sin(angle) * leftRadius;
            stitch.y = y;
        });

        right.forEach((stitch, index) => {
            const angle = Math.PI + Math.PI * 2 * index / right.length;
            stitch.x = rightCenter + Math.cos(angle) * rightRadius;
            stitch.z = Math.sin(angle) * rightRadius;
            stitch.y = y;
        });

        const leftJoinX = leftCenter + leftRadius;
        const rightJoinX = rightCenter - rightRadius;
        const bridgeOffset = spacing * 0.6;

        for (let index = 0; index < foundation.chainCount; index++) {
            const ratio = (index + 1) / (foundation.chainCount + 1);
            const x = leftJoinX + (rightJoinX - leftJoinX) * ratio;

            frontBridge[index].x = x;
            frontBridge[index].y = y;
            frontBridge[index].z = -bridgeOffset;

            const backIndex = foundation.chainCount - index - 1;
            backBridge[index].x =
                rightJoinX + (leftJoinX - rightJoinX) * ratio;
            backBridge[index].y = y;
            backBridge[index].z = bridgeOffset;

            frontBridge[index].joinAnchorIndex = index + 1;
            frontBridge[index].joinSide = "front";
            backBridge[index].joinAnchorIndex = backIndex + 1;
            backBridge[index].joinSide = "back";
        }
    }

    layoutJoinedContinuationRound(
        stitches,
        layerIndex,
        layerHeight,
        graph
    ) {
        const stitchMap = new Map(
            graph.stitches.map(stitch => [stitch.id, stitch])
        );
        const roundNumber = stitches[0].round;
        const previousRound = graph.rounds
            .filter(round => round.round < roundNumber)
            .sort((a, b) => b.round - a.round)[0];
        const contour = previousRound
            ? previousRound.stitchIds.map(id => stitchMap.get(id))
            : [
                ...graph.joinFoundation.stitches.left,
                ...graph.joinFoundation.stitches.bridgeFront,
                ...graph.joinFoundation.stitches.right,
                ...graph.joinFoundation.stitches.bridgeBack
            ].map(id => stitchMap.get(id));

        if (contour.length === stitches.length) {
            stitches.forEach((stitch, index) => {
                stitch.x = contour[index].x;
                stitch.z = contour[index].z;
                stitch.y = -(layerIndex * layerHeight);
            });
            return;
        }

        const perimeter = [];
        let totalLength = 0;

        contour.forEach((point, index) => {
            const next = contour[(index + 1) % contour.length];
            const dx = next.x - point.x;
            const dz = next.z - point.z;
            const length = Math.sqrt(dx * dx + dz * dz);

            perimeter.push({
                point,
                startLength: totalLength,
                endLength: totalLength + length
            });
            totalLength += length;
        });

        const count = stitches.length;
        const spacing = 20;
        if (!Number.isFinite(totalLength) || totalLength < 0.0001) {
            throw new Error(
                "Joined contour must have a finite, non-zero perimeter"
            );
        }

        const targetPerimeter = count * spacing;
        const contourScale = targetPerimeter / totalLength;
        const circleRadius = count * spacing / (Math.PI * 2);
        const center = contour.reduce(
            (sum, point) => ({
                x: sum.x + point.x / contour.length,
                z: sum.z + point.z / contour.length
            }),
            { x: 0, z: 0 }
        );
        const circleStartAngle = Math.atan2(
            contour[0].z - center.z,
            contour[0].x - center.x
        );
        const circleBlend = 0.08;

        const ringPositions = stitches.map((stitch, index) => {
            const targetLength = totalLength * index / count;
            const segmentIndex = perimeter.findIndex(
                item => targetLength <= item.endLength
            );
            const segment =
                perimeter[segmentIndex === -1
                    ? perimeter.length - 1
                    : segmentIndex];
            const next =
                contour[(segmentIndex + 1) % contour.length];
            const segmentLength = segment.endLength - segment.startLength;
            const ratio = segmentLength === 0
                ? 0
                : (targetLength - segment.startLength) / segmentLength;
            const sampledContourX =
                segment.point.x + (next.x - segment.point.x) * ratio;
            const sampledContourZ =
                segment.point.z + (next.z - segment.point.z) * ratio;
            const contourX =
                center.x + (sampledContourX - center.x) * contourScale;
            const contourZ =
                center.z + (sampledContourZ - center.z) * contourScale;
            const angle =
                circleStartAngle + Math.PI * 2 * index / count;
            const circleX = center.x + Math.cos(angle) * circleRadius;
            const circleZ = center.z + Math.sin(angle) * circleRadius;

            return {
                x: contourX * (1 - circleBlend) + circleX * circleBlend,
                z: contourZ * (1 - circleBlend) + circleZ * circleBlend
            };
        });
        const ringCenter = ringPositions.reduce(
            (sum, point) => ({
                x: sum.x + point.x / ringPositions.length,
                z: sum.z + point.z / ringPositions.length
            }),
            { x: 0, z: 0 }
        );
        let ringPerimeter = 0;
        ringPositions.forEach((point, index) => {
            const next = ringPositions[(index + 1) % ringPositions.length];
            ringPerimeter += Math.hypot(
                next.x - point.x,
                next.z - point.z
            );
        });
        if (!Number.isFinite(ringPerimeter) || ringPerimeter < 0.0001) {
            throw new Error(
                "Joined round must have a finite, non-zero perimeter"
            );
        }

        const ringScale = targetPerimeter / ringPerimeter;
        ringPositions.forEach((point, index) => {
            stitches[index].x =
                ringCenter.x + (point.x - ringCenter.x) * ringScale;
            stitches[index].z =
                ringCenter.z + (point.z - ringCenter.z) * ringScale;
            stitches[index].y = -(layerIndex * layerHeight);
        });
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

            const heightScale = {
                SC: 0.5,
                HDC: 0.75,
                DC: 1.0,
                TR: 1.25,
                DTR: 1.5
            };

            const height = 20 * (heightScale[stitch.type] ?? 0.5);

            let x = anchor.x;
            let z = stitch.chainSide === "back"
                    ? height
                    : -height;

           if (
                stitch.chainSide === "tip" &&
                stitch.chainClusterCount > 1
            ) {
                const ratio =
                    stitch.chainClusterIndex /
                    (stitch.chainClusterCount - 1);

                const angle = Math.PI * ratio;

                x += Math.sin(angle) * height;
                z = -Math.cos(angle) * height;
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

    solveFlatClosures(graph) {

        if (!graph.flatClosures?.length) {
            return;
        }

        const stitchMap = new Map(
            graph.stitches.map(s => [s.id, s])
        );

        for (const closure of graph.flatClosures) {

            for (const [leftId, rightId] of closure.pairs) {

                const a = stitchMap.get(leftId);
                const b = stitchMap.get(rightId);

                if (!a || !b) continue;

                this.solveDistance(
                    a,
                    b,
                    2
                );
            }
        }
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

    solveDistance(a, b, targetLength, stiffness = 1.0) {

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;

        const distance = Math.hypot(dx, dy, dz);

        if (distance < 1e-8) {
            return;
        }

        const correction =
            (distance - targetLength) / distance;

        const factor = correction * stiffness * 0.5;

        const offsetX = dx * factor;
        const offsetY = dy * factor;
        const offsetZ = dz * factor;

        // 두 코를 서로 가까워지거나 멀어지도록 이동
        a.x += offsetX;
        a.y += offsetY;
        a.z += offsetZ;

        b.x -= offsetX;
        b.y -= offsetY;
        b.z -= offsetZ;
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