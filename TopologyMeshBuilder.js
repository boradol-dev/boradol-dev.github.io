class TopologyMeshBuilder {
    build(graph) {
        graph.vertices = [];
        graph.triangles = [];
        this.createVertices(graph);

        if (graph.isChainPanel) {
            this.createChainPanelFaces(graph);
            return graph;
        }

        const roundEdgeMap = this.buildRoundEdgeMap( graph );
        const childMap = this.buildChildMap( graph );

        graph.stitches.forEach(
            parentA => {
                if (
                    parentA.type === "CHAIN" ||
                    parentA.type === "JOIN_LOOP" ||
                    parentA.type === "JOIN_CHAIN" ||
                    parentA.joinFoundationBase
                ) {
                    return;
                }

                const parentBId = roundEdgeMap.get( parentA.id );

                if ( !parentBId ) {
                    return;
                }

                const parentB = this.findStitch( graph, parentBId );
                const childrenA = childMap.get( parentA.id ) || [];
                const childrenB = childMap.get( parentB.id ) || [];

                this.generateFaces(
                    parentA,
                    parentB,
                    childrenA,
                    childrenB,
                    graph
                );
            }
        );

        this.createConstraintFaces(graph);
        this.createOvalFoundationFaces(graph);
        this.createJoinedLegFoundationFaces(graph);

        return graph;
    }
    createChainPanelFaces(graph) {
        const chainByIndex = new Map(
            graph.chainNodes.map(node => [
                node.index,
                graph.stitches.find(
                    stitch => stitch.id === node.stitchId
                )
            ])
        );
        const stitchesByAnchor = new Map();

        graph.stitches.forEach(stitch => {
            if (stitch.chainAnchorIndex === undefined) {
                return;
            }

            if (!stitchesByAnchor.has(stitch.chainAnchorIndex)) {
                stitchesByAnchor.set(stitch.chainAnchorIndex, {
                    front: [],
                    back: [],
                    tip: []
                });
            }
            stitchesByAnchor
                .get(stitch.chainAnchorIndex)[stitch.chainSide]
                .push(stitch);
        });

        const anchorIndices = [...stitchesByAnchor.keys()];
        const startIndex = Math.min(...anchorIndices);
        const tipIndex = Math.max(...anchorIndices);
        const startAnchor = chainByIndex.get(startIndex);
        const tipAnchor = chainByIndex.get(tipIndex);

        if (!startAnchor || !tipAnchor || startIndex >= tipIndex) {
            throw new Error("Chain panel requires distinct start and tip anchors");
        }

        const getSideStitch = (anchorIndex, side) => {
            const stitches =
                stitchesByAnchor.get(anchorIndex)?.[side] || [];
            if (stitches.length !== 1) {
                throw new Error(
                    `Chain panel requires one ${side} stitch at anchor ${anchorIndex}`
                );
            }
            return stitches[0];
        };
        const addQuad = (a, b, c, d) => {
            graph.triangles.push([a.id, b.id, c.id]);
            graph.triangles.push([a.id, c.id, d.id]);
        };

        for (let index = startIndex; index < tipIndex - 1; index++) {
            const chainStart = chainByIndex.get(index);
            const chainEnd = chainByIndex.get(index + 1);
            if (!chainStart || !chainEnd) {
                throw new Error(
                    `Chain panel is missing anchor ${index} or ${index + 1}`
                );
            }

            addQuad(
                chainStart,
                getSideStitch(index, "front"),
                getSideStitch(index + 1, "front"),
                chainEnd
            );
            addQuad(
                chainStart,
                chainEnd,
                getSideStitch(index + 1, "back"),
                getSideStitch(index, "back")
            );
        }

        const previousIndex = tipIndex - 1;
        const chainBeforeTip = chainByIndex.get(previousIndex);
        const tipStitches =
            stitchesByAnchor.get(tipIndex)?.tip || [];
        if (
            !chainBeforeTip ||
            tipStitches.length < 2 ||
            tipStitches.some(
                stitch =>
                    stitch.chainClusterCount !== tipStitches.length
            )
        ) {
            throw new Error(
                "Chain panel tip requires a multi-stitch DC turn cluster"
            );
        }

        const frontBeforeTip =
            getSideStitch(previousIndex, "front");
        const backBeforeTip =
            getSideStitch(previousIndex, "back");
        const firstTipStitch = tipStitches[0];
        const lastTipStitch = tipStitches[tipStitches.length - 1];

        graph.triangles.push(
            [chainBeforeTip.id, frontBeforeTip.id, firstTipStitch.id],
            [chainBeforeTip.id, firstTipStitch.id, tipAnchor.id],
            [tipAnchor.id, chainBeforeTip.id, backBeforeTip.id],
            [tipAnchor.id, backBeforeTip.id, lastTipStitch.id]
        );

        for (let index = 0; index < tipStitches.length - 1; index++) {
            graph.triangles.push([
                tipAnchor.id,
                tipStitches[index].id,
                tipStitches[index + 1].id
            ]);
        }
    }
    createJoinedLegFoundationFaces(graph) {
        const foundation = graph.joinFoundation;
        if (!foundation || !foundation.anchors || !foundation.stitches) {
            return;
        }

        const stitchMap = new Map(
            graph.stitches.map(stitch => [stitch.id, stitch])
        );
        const getStitches = ids =>
            ids.map(id => stitchMap.get(id));
        const leftAnchors = getStitches(foundation.anchors.left);
        const chainAnchors = getStitches(foundation.anchors.chain);
        const rightAnchors = getStitches(foundation.anchors.right);
        const leftRound = getStitches(foundation.stitches.left);
        const frontBridge = getStitches(foundation.stitches.bridgeFront);
        const rightRound = getStitches(foundation.stitches.right);
        const backBridge = getStitches(foundation.stitches.bridgeBack);

        if (
            [
                ...leftAnchors,
                ...chainAnchors,
                ...rightAnchors,
                ...leftRound,
                ...frontBridge,
                ...rightRound,
                ...backBridge
            ].some(stitch => !stitch)
        ) {
            throw new Error(
                "Joined-leg foundation contains a missing stitch"
            );
        }

        const addQuad = (parentA, parentB, childA, childB) => {
            graph.triangles.push(
                [parentA.id, parentB.id, childB.id],
                [parentA.id, childB.id, childA.id]
            );
        };

        for (let index = 0; index < leftAnchors.length - 1; index++) {
            addQuad(
                leftAnchors[index],
                leftAnchors[index + 1],
                leftRound[index],
                leftRound[index + 1]
            );
        }
        for (let index = 0; index < rightAnchors.length - 1; index++) {
            addQuad(
                rightAnchors[index],
                rightAnchors[index + 1],
                rightRound[index],
                rightRound[index + 1]
            );
        }

        const lastChainIndex = chainAnchors.length - 1;
        addQuad(
            leftAnchors[leftAnchors.length - 1],
            chainAnchors[0],
            leftRound[leftRound.length - 1],
            frontBridge[0]
        );
        addQuad(
            chainAnchors[0],
            leftAnchors[0],
            backBridge[backBridge.length - 1],
            leftRound[0]
        );
        addQuad(
            chainAnchors[lastChainIndex],
            rightAnchors[0],
            frontBridge[frontBridge.length - 1],
            rightRound[0]
        );
        addQuad(
            rightAnchors[rightAnchors.length - 1],
            chainAnchors[lastChainIndex],
            rightRound[rightRound.length - 1],
            backBridge[0]
        );

        for (let index = 0; index < lastChainIndex; index++) {
            addQuad(
                chainAnchors[index],
                chainAnchors[index + 1],
                frontBridge[index],
                frontBridge[index + 1]
            );

            const backIndex = backBridge.length - index - 1;
            addQuad(
                chainAnchors[index],
                chainAnchors[index + 1],
                backBridge[backIndex],
                backBridge[backIndex - 1]
            );
        }

        graph.triangles.push(
            [
                leftAnchors[leftAnchors.length - 1].id,
                chainAnchors[0].id,
                leftAnchors[0].id
            ],
            [
                rightAnchors[rightAnchors.length - 1].id,
                chainAnchors[lastChainIndex].id,
                rightAnchors[0].id
            ]
        );
    }
    createOvalFoundationFaces(graph) {
        const ovalRound =
            graph.rounds.find(
                round =>
                    graph.stitches
                        .filter(
                            stitch =>
                                stitch.round === round.round &&
                                stitch.chainAnchorIndex !== undefined
                        )
                        .length > 0
            );

        if (!ovalRound) {
            return;
        }

        const stitches =
            ovalRound.stitchIds
                .map(
                    id =>
                        graph.stitches.find(
                            stitch =>
                                stitch.id === id
                        )
                )
                .filter(
                    stitch =>
                        stitch
                );

        if (stitches.length < 3) {
            return;
        }

        const chainStitches = new Map(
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
        const findStitch = (anchorIndex, side, type) =>
            stitches.find(
                stitch =>
                    stitch.chainAnchorIndex === anchorIndex &&
                    stitch.chainSide === side &&
                    (!type || stitch.type === type)
            );
        const findCluster = (anchorIndex, side, type) =>
            stitches
                .filter(
                    stitch =>
                        stitch.chainAnchorIndex === anchorIndex &&
                        stitch.chainSide === side &&
                        stitch.type === type
                )
                .sort(
                    (a, b) =>
                        a.chainClusterIndex - b.chainClusterIndex
                );
        const chain = index => chainStitches.get(index);
        const front = index => findStitch(index, "front", "SC");
        const back = index => findStitch(index, "back", "SC");
        const startCluster = findCluster(2, "back", "INC");
        const endCluster = findCluster(6, "front", "SC3");
        const required = [
            chain(2), chain(3), chain(4), chain(5), chain(6),
            front(2), front(3), front(4), front(5),
            back(3), back(4), back(5),
            ...startCluster,
            ...endCluster
        ];

        if (required.some(item => !item) ||
            startCluster.length !== 2 ||
            endCluster.length !== 3) {
            throw new Error(
                "Oval foundation mesh requires five chain anchors, two start stitches, and three end stitches"
            );
        }

        const addTriangle = (a, b, c) => {
            const abX = b.x - a.x;
            const abZ = b.z - a.z;
            const acX = c.x - a.x;
            const acZ = c.z - a.z;
            const normalY = abZ * acX - abX * acZ;

            if (Math.abs(normalY) < 0.0001) {
                throw new Error(
                    "Oval foundation contains a degenerate triangle"
                );
            }

            graph.triangles.push(
                normalY > 0
                    ? [a.id, b.id, c.id]
                    : [a.id, c.id, b.id]
            );
        };
        const addQuad = (a, b, c, d) => {
            addTriangle(a, b, c);
            addTriangle(a, c, d);
        };

        addQuad(chain(2), chain(3), front(3), front(2));
        addQuad(chain(3), chain(4), front(4), front(3));
        addQuad(chain(4), chain(5), front(5), front(4));

        addTriangle(chain(5), chain(6), front(5));
        addTriangle(chain(6), chain(5), back(5));
        addQuad(chain(3), chain(4), back(4), back(3));
        addQuad(chain(4), chain(5), back(5), back(4));
        addTriangle(chain(2), chain(3), back(3));

        const startBoundary = [
            back(3),
            startCluster[0],
            startCluster[1],
            front(2)
        ];
        for (let i = 0; i < startBoundary.length - 1; i++) {
            addTriangle(
                chain(2),
                startBoundary[i],
                startBoundary[i + 1]
            );
        }

        const endBoundary = [
            front(5),
            endCluster[0],
            endCluster[1],
            endCluster[2],
            back(5)
        ];
        for (let i = 0; i < endBoundary.length - 1; i++) {
            addTriangle(
                chain(6),
                endBoundary[i],
                endBoundary[i + 1]
            );
        }
    }
    createConstraintFaces(graph) {
        const roundEdgeMap = this.buildRoundEdgeMap(graph);

        graph.constraintNodes.forEach(
            node => {
                if ( node.type !== "MR" && node.type !== "CLS" ) {
                    return;
                }

                const connected = graph.constraintEdges
                        .filter(
                            edge => edge.from === node.id || edge.to === node.id
                        )
                        .map(
                            edge => edge.from === node.id ? edge.to : edge.from
                        );

                for ( let i = 0; i < connected.length; i++ ) {
                    const a = connected[i];
                    const b = connected[ (i + 1) % connected.length ];

                    if(node.type == "MR") { 
                        graph.triangles.push([
                            node.id,
                            b,
                            a
                        ]);
                    } else {
                        graph.triangles.push([
                            node.id,
                            a,
                            b
                        ]);
                    }
                }
            }
        );
    }

    createVertices( graph ) {
        graph.stitches.forEach(
            stitch => {
                graph.vertices.push({
                    id: stitch.id,
                    x: stitch.x,
                    y: stitch.y,
                    z: stitch.z,
                    color: stitch.color
                });
            }
        );

        graph.constraintNodes.forEach(
            node => {

                graph.vertices.push({
                    id: node.id,
                    x: node.x,
                    y: node.y,
                    z: node.z
                });

            }
        );
    }

    buildRoundEdgeMap( graph ) {
        const map = new Map();
        graph.roundEdges.forEach(
            edge => {
                map.set( edge.from, edge.to );
            }
        );

        return map;
    }

    buildChildMap( graph ) {
        const map = new Map();        
        graph.stitches.forEach(
            stitch => {
                stitch.parentIds.forEach(
                    parentId => {
                        if ( !map.has( parentId ) ) {
                            map.set( parentId, [] );
                        }

                        map.get( parentId ).push( stitch.id );
                    }
                );
            }
        );

        return map;
    }

    findStitch( graph, id ) {
        return graph.stitches.find( stitch => stitch.id === id );
    }

    generateFaces( parentA, parentB, childrenA, childrenB, mesh ) {
        if(parentA.id == parentB.id && childrenA.length>1) {
            this.buildOneFaces(
                    parentA,
                    childrenA,
                    mesh
                );
            return;
        }
        const pattern = `${childrenA.length}-${childrenB.length}`;
        switch(pattern) {
            case "1-1":
            case "1-2":
                this.buildScFaces(
                    parentA,
                    parentB,
                    childrenA,
                    childrenB,
                    mesh
                );
                break;            
            case "2-1":
            case "2-2":
                this.buildIncFaces(
                    parentA,
                    parentB,
                    childrenA,
                    childrenB,
                    mesh
                );

                break;
        }
    }

    buildOneFaces(
        p1,
        c1,
        mesh
    ) {
        if (c1.lenth<2) {
            return;
        }

        for(let i=0;i<c1.length;i++) {
            mesh.triangles.push(
                [
                    p1.id,
                    c1[(i+1) % c1.length],
                    c1[i]
                ]
            );
        }
    }

    buildScFaces(
        p1,
        p2,
        c1,
        c2,
        mesh
    ) {

        if (
            !c1[0] ||
            !c2[0]
        ) {
            return;
        }

        mesh.triangles.push(
            [
                p1.id,
                p2.id,
                c2[0]
            ]
        );

        if (c1[0] === c2[0]) {
            return;
        }

        mesh.triangles.push(
            [
                p1.id,
                c2[0],
                c1[0]
            ]
        );
    }

    buildIncFaces(
        p1,
        p2,
        c1,
        c2,
        mesh
    ) {

        if (
            c1.length < 2
        ) {
            return;
        }

        mesh.triangles.push(
            [
                p1.id,
                c1[1],
                c1[0]
            ]
        );

        mesh.triangles.push(
            [
                p1.id,
                p2.id,
                c1[1]
            ]
        );

        if (
            c2[0]
        ) {

            mesh.triangles.push(
                [
                    p2.id,
                    c2[0],
                    c1[1]
                ]
            );
        }
    }
}