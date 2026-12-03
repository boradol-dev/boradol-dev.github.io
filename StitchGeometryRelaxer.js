class StitchGeometryRelaxer {

    constructor() {
        this.iterations = 80;

        // 솜 압력
        this.pressure = 2.0;

        // 실 길이
        this.roundEdgeLength = 20;
        this.parentEdgeLength = 20;
    }

    build(graph) {

        const stitchMap = new Map();

        graph.stitches.forEach(
            stitch => stitchMap.set(
                stitch.id,
                stitch
            )
        );

        for ( let iteration = 0; iteration < this.iterations; iteration++ ) {
            this.applyPressure(
                graph,
                stitchMap
            );

            this.solveRoundEdges(
                graph,
                stitchMap
            );

            this.solveParentEdges(
                graph,
                stitchMap
            );
            this.solveConstraintEdges(
                graph,
                stitchMap
            );
        }

        return graph;
    }

    applyPressure( graph, stitchMap ) {
        const center = this.calculateCenter(
            graph.stitches
        );

        graph.stitches.forEach(
            stitch => {
                let dx = stitch.x - center.x;
                let dy = stitch.y - center.y;
                let dz = stitch.z - center.z;

                const length = Math.sqrt(
                        dx * dx +
                        dy * dy +
                        dz * dz
                    );

                if (length < 0.0001) {
                    return;
                }

                dx /= length;
                dy /= length;
                dz /= length;

                stitch.x += dx * this.pressure;
                stitch.y += dy * this.pressure;
                stitch.z += dz * this.pressure;
            }
        );
    }

    solveRoundEdges( graph, stitchMap ) {
        graph.roundEdges.forEach(
            edge => {
                const a = stitchMap.get( edge.from );
                const b = stitchMap.get( edge.to );

                if (!a || !b) {
                    return;
                }

                this.solveDistance(
                    a,
                    b,
                    this.roundEdgeLength
                );
            }
        );
    }

    solveParentEdges( graph, stitchMap ) {
        graph.parentEdges.forEach(
            edge => {
                const parent = stitchMap.get( edge.from );
                const child = stitchMap.get( edge.to );

                if ( !parent || !child ) {
                    return;
                }

                this.solveDistance(
                    parent,
                    child,
                    this.parentEdgeLength
                );
            }
        );
    }

    solveDistance( a, b, targetLength, anchorA = false ) {

        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dz = b.z - a.z;

        const distance = Math.sqrt( dx*dx + dy*dy + dz*dz );

        if (distance < 0.0001) {
            return;
        }

        const offset = ( (distance - targetLength) / distance ) * 0.5;

        dx *= offset;
        dy *= offset;
        dz *= offset;

        if (anchorA) {
            b.x -= dx * 2;
            b.y -= dy * 2;
            b.z -= dz * 2;
        } else {
            a.x += dx;
            a.y += dy;
            a.z += dz;

            b.x -= dx;
            b.y -= dy;
            b.z -= dz;
        }
    }

    calculateCenter( stitches ) {
        if ( !stitches || stitches.length === 0 ) {
            return {
                x: 0,
                y: 0,
                z: 0
            };
        }

        let x = 0;
        let y = 0;
        let z = 0;

        stitches.forEach(
            stitch => {
                x += stitch.x;
                y += stitch.y;
                z += stitch.z;
            }
        );

        return {
            x: x / stitches.length,
            y: y / stitches.length,
            z: z / stitches.length
        };
    }

    solveConstraintEdges( graph, stitchMap ) {
        const nodeMap = new Map();

        graph.constraintNodes.forEach(
            node => {
                nodeMap.set(
                    node.id,
                    node
                );
            }
        );

        graph.constraintEdges.forEach(
            edge => {
                const a = nodeMap.get(edge.from) ?? stitchMap.get(edge.from);
                const b = nodeMap.get(edge.to) ?? stitchMap.get(edge.to);

                if (!a || !b) {
                    return;
                }

                let targetLength = 0;

                switch(edge.type) {

                    case "MR":
                        targetLength = 18;
                        break;

                    case "CLS":
                        targetLength = 18;
                        break;

                    default:
                        targetLength = this.parentEdgeLength;
                        break;
                }

                this.solveDistance(
                    a,
                    b,
                    targetLength,
                    true
                );

            }
        );
    }
}

window.StitchGeometryRelaxer =
    StitchGeometryRelaxer;