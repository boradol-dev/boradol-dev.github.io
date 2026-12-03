class TopologyMeshBuilder {
    build(graph) {
        graph.vertices = [];
        graph.triangles = [];
        this.createVertices(graph);

        const roundEdgeMap = this.buildRoundEdgeMap( graph );
        const childMap = this.buildChildMap( graph );

        graph.stitches.forEach(
            parentA => {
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

        return graph;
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